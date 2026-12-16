/**
 * Planes, clientes, vehículos y venta de mensualidades. Vender crea (o actualiza) el cliente
 * y el vehículo, la suscripción y su pago, todo en una transacción.
 */
import { sql } from "kysely";
import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import { validarPlacaParaTipo } from "@/core/operacion/placas";
import { normalizarDocumento } from "@/core/validacion/colombia";
import { type PlanForm, type Venta, esquemaVenta } from "@/core/mensualidades/esquemas";
import { periodoNuevo } from "@/core/mensualidades/vigencia";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";
import { avanzarConsecutivo, desdeConsecutivo, numeroFormateado } from "./consecutivos";

const normalizarNombre = (n: string) =>
  n
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// ---------- Planes ----------

export function listarPlanes() {
  return consultar(
    db
      .selectFrom("planes_mensualidad as p")
      .innerJoin("tipos_vehiculo as t", "t.id", "p.tipo_vehiculo_id")
      .selectAll("p")
      .select("t.nombre as tipo_vehiculo")
      .orderBy("t.nombre")
      .orderBy("p.dias"),
  );
}
export type Plan = Awaited<ReturnType<typeof listarPlanes>>[number];

export async function guardarPlan(sesion: Sesion | null, id: string | null, plan: PlanForm) {
  const s = exigir(sesion, "configurar");
  const fila = { ...plan, activo: plan.activo ? (1 as const) : (0 as const) };
  const nuevo = id ?? nuevoId();
  await enTransaccion([
    id
      ? db.updateTable("planes_mensualidad").set(fila).where("id", "=", id)
      : db.insertInto("planes_mensualidad").values({ id: nuevo, ...fila }),
    registroAuditoria(s, id ? "editar_plan" : "crear_plan", "planes_mensualidad", nuevo, plan),
  ]);
}

// ---------- Mensualidades ----------

function consultaSuscripciones() {
  return db
    .selectFrom("suscripciones as s")
    .innerJoin("vehiculos as v", "v.id", "s.vehiculo_id")
    .innerJoin("tipos_vehiculo as t", "t.id", "v.tipo_vehiculo_id")
    .innerJoin("clientes as c", "c.id", "s.cliente_id")
    .innerJoin("planes_mensualidad as p", "p.id", "s.plan_id")
    .leftJoin("pagos as pg", (j) => j.onRef("pg.suscripcion_id", "=", "s.id").on("pg.estado", "=", "valido"))
    .leftJoin("medios_pago as mp", "mp.id", "pg.medio_pago_id")
    .leftJoin("usuarios as u", "u.id", "pg.usuario_id")
    .select([
      "s.id",
      "s.inicio",
      "s.fin",
      "s.valor",
      "s.estado",
      "s.plan_id",
      "p.nombre as plan",
      "v.placa",
      "v.tipo_vehiculo_id",
      "t.nombre as tipo_vehiculo",
      "c.id as cliente_id",
      "c.nombre as cliente",
      "c.tipo_documento",
      "c.documento",
      "c.telefono",
      "pg.consecutivo_recibo",
      "pg.recibido",
      "mp.nombre as medio_pago",
      "u.nombre as cajero",
    ]);
}

/**
 * La última mensualidad (no anulada) de cada vehículo, la que define hasta cuándo está al día.
 * `cubierta_desde` es el inicio de la primera que no ha terminado: como las renovaciones se
 * encadenan sin huecos, el vehículo está cubierto desde ahí hasta el fin de la última.
 */
export function listarMensualidades(ahora = ahoraIso()) {
  return consultar(
    consultaSuscripciones()
      .select(
        sql<string | null>`(SELECT min(x.inicio) FROM suscripciones x
                     WHERE x.vehiculo_id = s.vehiculo_id AND x.estado <> 'anulada' AND x.fin > ${ahora})`.as(
          "cubierta_desde",
        ),
      )
      .where("s.estado", "<>", "anulada")
      .where(
        "s.fin",
        "=",
        sql<string>`(SELECT max(fin) FROM suscripciones x WHERE x.vehiculo_id = s.vehiculo_id AND x.estado <> 'anulada')`,
      )
      .orderBy("s.fin"),
  );
}
export type FilaMensualidad = Awaited<ReturnType<typeof listarMensualidades>>[number];

export async function obtenerMensualidad(id: string) {
  const [m] = await consultar(consultaSuscripciones().where("s.id", "=", id));
  if (!m) throw new Error("No se encontró la mensualidad");
  return m;
}
export type Mensualidad = Awaited<ReturnType<typeof obtenerMensualidad>>;

/** Lo que ya se sabe de una placa: su vehículo, su cliente y hasta cuándo tiene mensualidad. */
export async function datosPorPlaca(placa: string) {
  const [v] = await consultar(
    db
      .selectFrom("vehiculos as v")
      .leftJoin("clientes as c", "c.id", "v.cliente_id")
      .select([
        "v.id",
        "v.tipo_vehiculo_id",
        "v.cliente_id",
        "c.nombre as cliente_nombre",
        "c.tipo_documento as cliente_tipo_documento",
        "c.documento as cliente_documento",
        "c.telefono as cliente_telefono",
        sql<
          string | null
        >`(SELECT max(fin) FROM suscripciones x WHERE x.vehiculo_id = v.id AND x.estado <> 'anulada')`.as(
          "fin",
        ),
      ])
      .where("v.placa", "=", placa),
  );
  return v ?? null;
}
export type DatosPlaca = NonNullable<Awaited<ReturnType<typeof datosPorPlaca>>>;

/**
 * Vende o renueva una mensualidad. El periodo empieza hoy o, si hay una vigente, cuando
 * esta termina. El pago entra al turno abierto de quien vende.
 */
export async function venderMensualidad(sesion: Sesion | null, turnoId: string, datos: Venta, plan: Plan) {
  const s = exigir(sesion, "operar");
  const venta = esquemaVenta.parse(datos);
  if (!plan.activo) throw new Error("El plan está inactivo");
  if (venta.recibido != null && venta.recibido < plan.valor)
    throw new Error("El efectivo recibido no alcanza");
  const ahora = ahoraIso();
  const existente = await datosPorPlaca(venta.placa);
  if (existente && existente.tipo_vehiculo_id !== plan.tipo_vehiculo_id)
    throw new Error("El plan no corresponde al tipo de vehículo registrado para esa placa");
  // Un vehículo nuevo debe tener la placa de su tipo. Uno ya registrado conserva su tipo.
  if (!existente) {
    const errorPlaca = validarPlacaParaTipo(venta.placa, plan.tipo_vehiculo);
    if (errorPlaca) throw new Error(errorPlaca);
  }
  const periodo = periodoNuevo(ahora, plan.dias, existente?.fin ?? null);

  // Si la placa ya tiene cliente y es la misma persona, se actualizan sus datos; si el
  // vehículo cambió de dueño, se crea un cliente nuevo y no se toca el anterior.
  const mismaPersona =
    !!existente?.cliente_id &&
    (venta.cliente_documento && existente.cliente_documento
      ? venta.cliente_documento === normalizarDocumento(existente.cliente_documento)
      : normalizarNombre(venta.cliente_nombre) === normalizarNombre(existente.cliente_nombre ?? ""));
  const clienteId = mismaPersona && existente?.cliente_id ? existente.cliente_id : nuevoId();
  const vehiculoId = existente?.id ?? nuevoId();
  const suscripcionId = nuevoId();
  const pagoId = nuevoId();
  const cliente = {
    nombre: venta.cliente_nombre,
    // Sin documento, el tipo no dice nada: se deja el que había.
    tipo_documento: venta.cliente_documento ? venta.cliente_tipo_documento : "",
    documento: venta.cliente_documento,
    telefono: venta.cliente_telefono,
  };
  // Al actualizar, un campo vacío en el formulario no borra lo que ya estaba guardado.
  const cambiosCliente = Object.fromEntries(Object.entries(cliente).filter(([, v]) => v !== ""));

  await enTransaccion([
    mismaPersona
      ? db.updateTable("clientes").set(cambiosCliente).where("id", "=", clienteId)
      : db.insertInto("clientes").values({
          id: clienteId,
          correo: "",
          ...cliente,
          tipo_documento: venta.cliente_tipo_documento,
        }),
    existente
      ? db.updateTable("vehiculos").set({ cliente_id: clienteId }).where("id", "=", vehiculoId)
      : db.insertInto("vehiculos").values({
          id: vehiculoId,
          placa: venta.placa,
          tipo_vehiculo_id: plan.tipo_vehiculo_id,
          cliente_id: clienteId,
          observacion: "",
        }),
    db.insertInto("suscripciones").values({
      id: suscripcionId,
      cliente_id: clienteId,
      vehiculo_id: vehiculoId,
      plan_id: plan.id,
      inicio: periodo.inicio,
      fin: periodo.fin,
      valor: plan.valor,
      estado: "vigente",
    }),
    db
      .insertInto("pagos")
      .columns([
        "id",
        "consecutivo_recibo",
        "fecha",
        "concepto",
        "valor",
        "estado",
        "turno_id",
        "usuario_id",
        "medio_pago_id",
        "suscripcion_id",
        "recibido",
      ])
      .expression(
        desdeConsecutivo("recibo").select((eb) => [
          eb.val(pagoId).as("id"),
          numeroFormateado().as("consecutivo_recibo"),
          eb.val(ahora).as("fecha"),
          eb.val("mensualidad").as("concepto"),
          eb.val(plan.valor).as("valor"),
          eb.val("valido").as("estado"),
          eb.val(turnoId).as("turno_id"),
          eb.val(s.usuario_id).as("usuario_id"),
          eb.val(venta.medio_pago_id).as("medio_pago_id"),
          eb.val(suscripcionId).as("suscripcion_id"),
          eb.val(venta.recibido).as("recibido"),
        ]),
      ),
    avanzarConsecutivo("recibo"),
    registroAuditoria(
      s,
      existente?.fin ? "renovar_mensualidad" : "vender_mensualidad",
      "suscripciones",
      suscripcionId,
      {
        placa: venta.placa,
        plan_id: plan.id,
        ...periodo,
      },
    ),
  ]);
  return obtenerMensualidad(suscripcionId);
}
