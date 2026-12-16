/**
 * Caja: retiros e ingresos de efectivo durante el turno, consulta de todos los turnos para el
 * administrador y anulaciones autorizadas con la clave de un administrador.
 */
import { sql } from "kysely";
import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion, enTransaccionAutorizada } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";

// ---------- Movimientos ----------

export interface NuevoMovimiento {
  tipo: "retiro" | "ingreso";
  valor: number;
  motivo: string;
}

export async function registrarMovimiento(sesion: Sesion | null, turnoId: string, m: NuevoMovimiento) {
  const s = exigir(sesion, "operar");
  if (!Number.isInteger(m.valor) || m.valor <= 0)
    throw new Error("El valor debe ser mayor que cero, en pesos");
  if (!m.motivo.trim()) throw new Error("Escriba el motivo");
  const id = nuevoId();
  await enTransaccion([
    db.insertInto("movimientos_caja").values({
      id,
      turno_id: turnoId,
      usuario_id: s.usuario_id,
      tipo: m.tipo,
      valor: m.valor,
      motivo: m.motivo.trim(),
      fecha: ahoraIso(),
    }),
    registroAuditoria(s, `movimiento_${m.tipo}`, "movimientos_caja", id, m),
  ]);
}

export function listarMovimientos(turnoId: string) {
  return consultar(
    db.selectFrom("movimientos_caja").selectAll().where("turno_id", "=", turnoId).orderBy("fecha", "desc"),
  );
}
export type Movimiento = Awaited<ReturnType<typeof listarMovimientos>>[number];

// ---------- Turnos de todos (administrador) ----------

export function listarTurnos(limite = 200) {
  return consultar(
    db
      .selectFrom("turnos as t")
      .innerJoin("usuarios as u", "u.id", "t.usuario_id")
      .leftJoin("usuarios as cp", "cp.id", "t.cerrado_por")
      .selectAll("t")
      .select(["u.nombre as cajero", "cp.nombre as cerrado_por_nombre"])
      // Lo cobrado en efectivo en el turno: con la base explica el efectivo esperado.
      .select(
        sql<number>`(
          SELECT coalesce(sum(p.valor), 0) FROM pagos p JOIN medios_pago m ON m.id = p.medio_pago_id
          WHERE p.turno_id = t.id AND p.estado = 'valido' AND m.es_efectivo = 1
        )`.as("cobrado_efectivo"),
      )
      // Lo cobrado por otros medios de pago: no va en el cajón, por eso se muestra aparte del
      // cuadre de efectivo.
      .select(
        sql<string | null>`(
          SELECT json_group_array(json_object('nombre', m.nombre, 'total', x.total))
          FROM (SELECT p.medio_pago_id, sum(p.valor) AS total FROM pagos p
                WHERE p.turno_id = t.id AND p.estado = 'valido' GROUP BY p.medio_pago_id) x
          JOIN medios_pago m ON m.id = x.medio_pago_id
          WHERE m.es_efectivo = 0
        )`.as("otros_medios_json"),
      )
      .orderBy("t.abierto_en", "desc")
      .limit(limite),
  ).then((filas) =>
    filas.map(({ otros_medios_json, ...t }) => ({ ...t, otrosMedios: leerOtrosMedios(otros_medios_json) })),
  );
}
export type FilaTurno = Awaited<ReturnType<typeof listarTurnos>>[number];

function leerOtrosMedios(json: string | null): { nombre: string; total: number }[] {
  const medios = json ? (JSON.parse(json) as { nombre: string; total: number }[]) : [];
  return medios.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

// ---------- Anulaciones ----------

/** Lo que se puede anular: el cobro de una estadía (o una entrada sin cobro) o una mensualidad. */
export type Anulable =
  | {
      tipo: "estadia";
      estadia_id: string;
      consecutivo: string;
      placa: string;
      estado: "abierta" | "cerrada";
      fecha: string;
      valor: number | null;
      pago_id: string | null;
      consecutivo_recibo: string | null;
    }
  | {
      tipo: "mensualidad";
      suscripcion_id: string;
      placa: string;
      cliente: string;
      fecha: string;
      valor: number;
      pago_id: string | null;
      consecutivo_recibo: string | null;
    };

/** Busca por número de recibo (R000012) o de tiquete (T000034). */
export async function buscarAnulable(texto: string): Promise<Anulable> {
  const a = await buscar(texto);
  if (a.pago_id) {
    // La base también lo exige al registrar la anulación.
    const [p] = await consultar(
      db
        .selectFrom("pagos as p")
        .innerJoin("turnos as t", "t.id", "p.turno_id")
        .select("t.estado")
        .where("p.id", "=", a.pago_id),
    );
    if (p?.estado === "cerrado")
      throw new Error(
        `El recibo ${a.consecutivo_recibo ?? ""} es de un turno ya cerrado. Registre la devolución como un retiro de caja`,
      );
  }
  return a;
}

async function buscar(texto: string): Promise<Anulable> {
  const t = texto.trim().toUpperCase();
  const [pago] = await consultar(
    db
      .selectFrom("pagos")
      .select(["id", "estado", "estadia_id", "suscripcion_id", "consecutivo_recibo"])
      .where("consecutivo_recibo", "=", t),
  );
  if (pago?.estado === "anulado") throw new Error(`El recibo ${t} ya está anulado`);

  if (pago?.suscripcion_id) {
    const [m] = await consultar(
      db
        .selectFrom("suscripciones as s")
        .innerJoin("vehiculos as v", "v.id", "s.vehiculo_id")
        .innerJoin("clientes as c", "c.id", "s.cliente_id")
        .innerJoin("pagos as p", "p.suscripcion_id", "s.id")
        .select(["s.id", "s.estado", "s.valor", "v.placa", "c.nombre", "p.fecha"])
        .where("s.id", "=", pago.suscripcion_id),
    );
    if (!m) throw new Error("No se encontró la mensualidad");
    if (m.estado === "anulada") throw new Error("La mensualidad ya está anulada");
    return {
      tipo: "mensualidad",
      suscripcion_id: m.id,
      placa: m.placa,
      cliente: m.nombre,
      fecha: m.fecha,
      valor: m.valor,
      pago_id: pago.id,
      consecutivo_recibo: pago.consecutivo_recibo,
    };
  }

  const consulta = db
    .selectFrom("estadias as e")
    .leftJoin("pagos as p", (j) => j.onRef("p.estadia_id", "=", "e.id").on("p.estado", "=", "valido"))
    .select([
      "e.id",
      "e.consecutivo",
      "e.placa",
      "e.estado",
      "e.entrada_en",
      "e.salida_en",
      "e.valor",
      "p.id as pago_id",
      "p.consecutivo_recibo",
    ]);
  const [e] = await consultar(
    pago?.estadia_id ? consulta.where("e.id", "=", pago.estadia_id) : consulta.where("e.consecutivo", "=", t),
  );
  if (!e) throw new Error(`No se encontró el recibo o tiquete ${t}`);
  if (e.estado === "anulada") throw new Error(`El tiquete ${e.consecutivo} ya está anulado`);
  return {
    tipo: "estadia",
    estadia_id: e.id,
    consecutivo: e.consecutivo,
    placa: e.placa,
    estado: e.estado,
    fecha: e.salida_en ?? e.entrada_en,
    valor: e.valor,
    pago_id: e.pago_id,
    consecutivo_recibo: e.consecutivo_recibo,
  };
}

export interface Credenciales {
  usuario: string;
  clave: string;
}

/**
 * Anula con la autorización de un administrador: el pago, si lo hay, y la estadía o la
 * mensualidad, en una sola transacción. Queda en `anulaciones` a nombre del administrador
 * (usuario_sesion() en la base) y con quien la pidió.
 */
export async function anular(sesion: Sesion | null, a: Anulable, motivo: string, credenciales: Credenciales) {
  const s = exigir(sesion, "operar");
  if (!motivo.trim()) throw new Error("Escriba el motivo de la anulación");
  const fecha = ahoraIso();
  const registro = (entidad: "pago" | "estadia" | "suscripcion", entidadId: string) =>
    db.insertInto("anulaciones").values({
      id: nuevoId(),
      entidad,
      entidad_id: entidadId,
      motivo: motivo.trim(),
      fecha,
      usuario_admin_id: sql<string>`usuario_sesion()`,
      solicitante_id: s.usuario_id,
    });
  const sentencias = [];
  if (a.pago_id) {
    sentencias.push(db.updateTable("pagos").set({ estado: "anulado" }).where("id", "=", a.pago_id));
    sentencias.push(registro("pago", a.pago_id));
  }
  if (a.tipo === "estadia") {
    sentencias.push(db.updateTable("estadias").set({ estado: "anulada" }).where("id", "=", a.estadia_id));
    sentencias.push(registro("estadia", a.estadia_id));
  } else {
    sentencias.push(
      db.updateTable("suscripciones").set({ estado: "anulada" }).where("id", "=", a.suscripcion_id),
    );
    sentencias.push(registro("suscripcion", a.suscripcion_id));
  }
  sentencias.push(
    registroAuditoria(
      s,
      "anular",
      a.tipo === "estadia" ? "estadias" : "suscripciones",
      a.tipo === "estadia" ? a.estadia_id : a.suscripcion_id,
      {
        motivo,
        pago_id: a.pago_id,
        solicitante: s.usuario_id,
      },
    ),
  );
  await enTransaccionAutorizada(sentencias, credenciales.usuario, credenciales.clave);
}

export function listarAnulaciones(limite = 200) {
  return consultar(
    db
      .selectFrom("anulaciones as a")
      .innerJoin("usuarios as ad", "ad.id", "a.usuario_admin_id")
      .leftJoin("usuarios as so", "so.id", "a.solicitante_id")
      .leftJoin("pagos as p", (j) => j.on("a.entidad", "=", "pago").onRef("p.id", "=", "a.entidad_id"))
      .leftJoin("estadias as e", (j) => j.on("a.entidad", "=", "estadia").onRef("e.id", "=", "a.entidad_id"))
      .leftJoin("suscripciones as su", (j) =>
        j.on("a.entidad", "=", "suscripcion").onRef("su.id", "=", "a.entidad_id"),
      )
      .leftJoin("vehiculos as v", "v.id", "su.vehiculo_id")
      .leftJoin("gastos as g", (j) => j.on("a.entidad", "=", "gasto").onRef("g.id", "=", "a.entidad_id"))
      .select([
        "a.id",
        "a.entidad",
        "a.motivo",
        "a.fecha",
        "ad.nombre as administrador",
        "so.nombre as solicitante",
        sql<string>`coalesce(p.consecutivo_recibo, e.consecutivo, v.placa, g.descripcion, '')`.as(
          "documento",
        ),
        sql<number | null>`coalesce(p.valor, e.valor, su.valor, g.valor)`.as("valor"),
        sql<string | null>`coalesce(e.placa, v.placa)`.as("placa"),
      ])
      .orderBy("a.fecha", "desc")
      .limit(limite),
  );
}
export type FilaAnulacion = Awaited<ReturnType<typeof listarAnulaciones>>[number];
