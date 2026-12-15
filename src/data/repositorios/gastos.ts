/**
 * Gastos y sus categorías. Un gasto pagado con el efectivo del cajón lleva el turno y resta
 * del efectivo esperado; los demás los registra el administrador. No se borran: se anulan.
 */
import {
  esquemaCategoria,
  esquemaGasto,
  type CategoriaForm,
  type GastoForm,
} from "@/core/contabilidad/esquemas";
import { type Dia, esDia, limites, type Rango } from "@/core/contabilidad/periodos";
import { aIsoConZona, ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";

// ---------- Categorías ----------

export function listarCategorias() {
  return consultar(db.selectFrom("categorias_gasto").selectAll().orderBy("activo", "desc").orderBy("nombre"));
}
export type CategoriaGasto = Awaited<ReturnType<typeof listarCategorias>>[number];

export async function guardarCategoria(sesion: Sesion | null, id: string | null, c: CategoriaForm) {
  const s = exigir(sesion, "configurar");
  const v = esquemaCategoria.parse(c);
  const valores = { nombre: v.nombre, activo: (v.activo ? 1 : 0) as 0 | 1 };
  const nuevo = id ?? nuevoId();
  await enTransaccion([
    id
      ? db.updateTable("categorias_gasto").set(valores).where("id", "=", id)
      : db.insertInto("categorias_gasto").values({ id: nuevo, ...valores }),
    registroAuditoria(
      s,
      id ? "actualizar_categoria_gasto" : "crear_categoria_gasto",
      "categorias_gasto",
      nuevo,
      v,
    ),
  ]);
}

// ---------- Gastos ----------

/**
 * Registra un gasto. Con `turnoId` sale del efectivo del cajón de ese turno (lo puede hacer
 * el cajero); sin turno lo registra el administrador, con la fecha en que se pagó.
 */
export async function registrarGasto(
  sesion: Sesion | null,
  g: GastoForm,
  origen: { turnoId: string } | { fecha: Dia },
) {
  const s = "turnoId" in origen ? exigir(sesion, "operar") : exigir(sesion, "ver_contabilidad");
  const v = esquemaGasto.parse(g);
  let fecha = ahoraIso();
  if ("fecha" in origen) {
    if (!esDia(origen.fecha)) throw new Error("Elija la fecha del gasto");
    // Un gasto de otro día queda al mediodía de ese día; uno de hoy, con la hora actual.
    if (!fecha.startsWith(origen.fecha)) {
      const [a, m, d] = origen.fecha.split("-").map(Number);
      fecha = aIsoConZona(new Date(a, m - 1, d, 12, 0, 0));
    }
  }
  const id = nuevoId();
  await enTransaccion([
    db.insertInto("gastos").values({
      id,
      fecha,
      descripcion: v.descripcion,
      valor: v.valor,
      soporte: v.soporte || null,
      categoria_id: v.categoria_id,
      medio_pago_id: v.medio_pago_id,
      usuario_id: s.usuario_id,
      turno_id: "turnoId" in origen ? origen.turnoId : null,
      estado: "valido",
    }),
    registroAuditoria(s, "registrar_gasto", "gastos", id, v),
  ]);
  return id;
}

function consultaGastos() {
  return db
    .selectFrom("gastos as g")
    .innerJoin("categorias_gasto as c", "c.id", "g.categoria_id")
    .innerJoin("medios_pago as m", "m.id", "g.medio_pago_id")
    .innerJoin("usuarios as u", "u.id", "g.usuario_id")
    .leftJoin("turnos as t", "t.id", "g.turno_id")
    .select([
      "g.id",
      "g.fecha",
      "g.descripcion",
      "g.valor",
      "g.soporte",
      "g.estado",
      "g.turno_id",
      "c.nombre as categoria",
      "m.nombre as medio_pago",
      "u.nombre as usuario",
      "t.estado as turno_estado",
    ]);
}

/** Gastos del rango, anulados incluidos (se muestran tachados). */
export function listarGastos(r: Rango) {
  const l = limites(r);
  return consultar(
    consultaGastos()
      .where("g.fecha", ">=", l.desde)
      .where("g.fecha", "<", l.hastaExclusivo)
      .orderBy("g.fecha", "desc"),
  );
}
export type FilaGasto = Awaited<ReturnType<typeof listarGastos>>[number];

export function listarGastosTurno(turnoId: string) {
  return consultar(consultaGastos().where("g.turno_id", "=", turnoId).orderBy("g.fecha", "desc"));
}

/** Anula un gasto (solo el administrador). Si salió de un turno, ese turno debe seguir abierto. */
export async function anularGasto(sesion: Sesion | null, gastoId: string, motivo: string) {
  const s = exigir(sesion, "anular");
  if (!motivo.trim()) throw new Error("Escriba el motivo de la anulación");
  await enTransaccion([
    db.updateTable("gastos").set({ estado: "anulado" }).where("id", "=", gastoId),
    db.insertInto("anulaciones").values({
      id: nuevoId(),
      entidad: "gasto",
      entidad_id: gastoId,
      motivo: motivo.trim(),
      fecha: ahoraIso(),
      usuario_admin_id: s.usuario_id,
      solicitante_id: null,
    }),
    registroAuditoria(s, "anular", "gastos", gastoId, { motivo: motivo.trim() }),
  ]);
}
