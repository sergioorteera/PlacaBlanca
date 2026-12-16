/**
 * Turnos de caja: cada cajero abre el suyo con una base en efectivo, opera y lo cierra
 * contando el efectivo. La base exige que todo quede a nombre de quien abrió el turno.
 */
import { sql } from "kysely";
import { type Conteo, conteoCompacto, totalConteo, validarConteo } from "@/core/caja/arqueo";
import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";
import { avanzarConsecutivo, siguienteNumero } from "./consecutivos";

export async function obtenerTurnoAbierto(usuarioId: string) {
  const [t] = await consultar(
    db
      .selectFrom("turnos")
      .selectAll()
      .where("usuario_id", "=", usuarioId)
      .where("estado", "=", "abierto")
      .limit(1),
  );
  return t ?? null;
}
export type Turno = NonNullable<Awaited<ReturnType<typeof obtenerTurnoAbierto>>>;

export async function obtenerTurno(id: string) {
  const [t] = await consultar(
    db
      .selectFrom("turnos")
      .innerJoin("usuarios", "usuarios.id", "turnos.usuario_id")
      .leftJoin("usuarios as cp", "cp.id", "turnos.cerrado_por")
      .selectAll("turnos")
      .select(["usuarios.nombre as cajero", "cp.nombre as cerrado_por_nombre"])
      .where("turnos.id", "=", id),
  );
  if (!t) throw new Error("No se encontró el turno");
  return t;
}

export async function abrirTurno(sesion: Sesion | null, baseInicial: number) {
  const s = exigir(sesion, "operar");
  if (!Number.isInteger(baseInicial) || baseInicial < 0)
    throw new Error("La base debe ser un valor en pesos");
  const id = nuevoId();
  await enTransaccion([
    db.insertInto("turnos").values({
      id,
      usuario_id: s.usuario_id,
      abierto_en: ahoraIso(),
      base_inicial: baseInicial,
      estado: "abierto",
    }),
    registroAuditoria(s, "abrir_turno", "turnos", id, { base_inicial: baseInicial }),
  ]);
}

/** Efectivo que debería haber en el cajón: base + pagos en efectivo + ingresos - retiros. */
function efectivoEsperadoSql(turnoId: string) {
  return sql<number>`(
    SELECT t.base_inicial
      + coalesce((SELECT sum(p.valor) FROM pagos p JOIN medios_pago m ON m.id = p.medio_pago_id
                  WHERE p.turno_id = t.id AND p.estado = 'valido' AND m.es_efectivo = 1), 0)
      + coalesce((SELECT sum(CASE mc.tipo WHEN 'ingreso' THEN mc.valor ELSE -mc.valor END)
                  FROM movimientos_caja mc WHERE mc.turno_id = t.id), 0)
      - coalesce((SELECT sum(g.valor) FROM gastos g WHERE g.turno_id = t.id AND g.estado = 'valido'), 0)
    FROM turnos t WHERE t.id = ${turnoId}
  )`;
}

/** Lo recaudado en el turno, por medio de pago, y lo que se movió en él. */
export async function resumenTurno(turnoId: string) {
  const [porMedio, [cuentas], [esperado]] = await Promise.all([
    consultar(
      db
        .selectFrom("medios_pago as m")
        .leftJoin(
          (eb) =>
            eb
              .selectFrom("pagos")
              .select([
                "medio_pago_id",
                sql<number>`sum(valor)`.as("total"),
                sql<number>`count(*)`.as("cantidad"),
              ])
              .where("turno_id", "=", turnoId)
              .where("estado", "=", "valido")
              .groupBy("medio_pago_id")
              .as("p"),
          (j) => j.onRef("p.medio_pago_id", "=", "m.id"),
        )
        .select([
          "m.id",
          "m.nombre",
          "m.es_efectivo",
          sql<number>`coalesce(p.total, 0)`.as("total"),
          sql<number>`coalesce(p.cantidad, 0)`.as("cantidad"),
        ])
        .where((eb) => eb.or([eb("m.activo", "=", 1), eb("p.total", "is not", null)]))
        .orderBy("m.es_efectivo", "desc")
        .orderBy("m.nombre"),
    ),
    consultar(
      db.selectNoFrom([
        sql<number>`(SELECT count(*) FROM estadias WHERE turno_entrada_id = ${turnoId})`.as("entradas"),
        sql<number>`(SELECT count(*) FROM estadias WHERE turno_salida_id = ${turnoId})`.as("salidas"),
      ]),
    ),
    consultar(db.selectNoFrom(efectivoEsperadoSql(turnoId).as("valor"))),
  ]);
  const total = porMedio.reduce((s, m) => s + m.total, 0);
  // Los otros medios de pago no entran al cajón: se informan aparte del cuadre de efectivo.
  const otrosMedios = porMedio.filter((m) => !m.es_efectivo && m.total > 0);
  return {
    porMedio,
    total,
    otrosMedios,
    totalOtrosMedios: otrosMedios.reduce((s, m) => s + m.total, 0),
    entradas: cuentas.entradas,
    salidas: cuentas.salidas,
    efectivoEsperado: esperado.valor,
  };
}
export type ResumenTurno = Awaited<ReturnType<typeof resumenTurno>>;

/**
 * Cierra el turno: el esperado y la diferencia se calculan en la misma sentencia,
 * con los pagos tal como están en la base al momento de cerrar.
 */
export async function cerrarTurno(
  sesion: Sesion | null,
  turnoId: string,
  efectivoContado: number,
  arqueo: Conteo | null = null,
) {
  const s = exigir(sesion, "operar");
  if (!Number.isInteger(efectivoContado) || efectivoContado < 0)
    throw new Error("El efectivo contado debe ser un valor en pesos");
  if (arqueo) {
    const error = validarConteo(arqueo);
    if (error) throw new Error(error);
    if (totalConteo(arqueo) !== efectivoContado) throw new Error("El arqueo no suma el efectivo contado");
  }
  const esperado = efectivoEsperadoSql(turnoId);
  await enTransaccion([
    db
      .updateTable("turnos")
      .set({
        estado: "cerrado",
        cerrado_en: ahoraIso(),
        efectivo_contado: efectivoContado,
        efectivo_esperado: esperado,
        diferencia: sql<number>`${efectivoContado} - ${esperado}`,
        consecutivo_cierre: siguienteNumero("cierre"),
        arqueo: arqueo ? JSON.stringify(conteoCompacto(arqueo)) : null,
        cerrado_por: s.usuario_id,
      })
      .where("id", "=", turnoId),
    avanzarConsecutivo("cierre"),
    registroAuditoria(s, "cerrar_turno", "turnos", turnoId, { efectivo_contado: efectivoContado }),
  ]);
  return obtenerTurno(turnoId);
}
