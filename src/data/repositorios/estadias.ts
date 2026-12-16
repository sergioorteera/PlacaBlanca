/**
 * Entradas y salidas. El cobro lo calcula `core/operacion/cobro`; aquí se reúnen los datos
 * que necesita (tarifa, mensualidad) y se guardan entrada, salida y pago en una transacción.
 */
import { type DetalleCobro, calcularCobro } from "@/core/operacion/cobro";
import { ahoraIso } from "@/core/fechas";
import { validarPlacaParaTipo } from "@/core/operacion/placas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";
import { avanzarConsecutivo, desdeConsecutivo, numeroFormateado } from "./consecutivos";

function consultaEstadias() {
  return db
    .selectFrom("estadias as e")
    .innerJoin("tipos_vehiculo as tv", "tv.id", "e.tipo_vehiculo_id")
    .leftJoin("pagos as p", (j) => j.onRef("p.estadia_id", "=", "e.id").on("p.estado", "=", "valido"))
    .leftJoin("medios_pago as mp", "mp.id", "p.medio_pago_id")
    .leftJoin("usuarios as ue", "ue.id", "e.usuario_entrada_id")
    .leftJoin("usuarios as us", "us.id", "e.usuario_salida_id")
    .select([
      "e.id",
      "e.consecutivo",
      "e.placa",
      "e.tipo_vehiculo_id",
      "tv.nombre as tipo_vehiculo",
      "e.tarifa_id",
      "e.suscripcion_id",
      "e.entrada_en",
      "e.salida_en",
      "e.minutos",
      "e.valor",
      "e.detalle_cobro",
      "e.estado",
      "ue.nombre as cajero_entrada",
      "us.nombre as cajero_salida",
      "p.consecutivo_recibo",
      "p.recibido",
      "mp.nombre as medio_pago",
      "mp.es_efectivo",
    ]);
}

export async function listarVehiculosDentro() {
  return consultar(consultaEstadias().where("e.estado", "=", "abierta").orderBy("e.entrada_en", "desc"));
}
export type Estadia = Awaited<ReturnType<typeof listarVehiculosDentro>>[number];

export async function obtenerEstadia(id: string) {
  const [e] = await consultar(consultaEstadias().where("e.id", "=", id));
  if (!e) throw new Error("No se encontró la estadía");
  return e;
}

export class NoEncontrada extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "NoEncontrada";
  }
}

/**
 * Busca el vehículo que va a salir por placa o por el código del tiquete escaneado.
 * Si el tiquete ya tuvo salida lo dice, para que el cajero no lo busque por otro lado.
 */
export async function buscarParaSalida(texto: string) {
  const [abierta] = await consultar(
    consultaEstadias()
      .where("e.estado", "=", "abierta")
      .where((eb) => eb.or([eb("e.placa", "=", texto), eb("e.consecutivo", "=", texto)]))
      .limit(1),
  );
  if (abierta) return abierta;
  const [anterior] = await consultar(
    db.selectFrom("estadias").select(["consecutivo", "estado", "salida_en"]).where("consecutivo", "=", texto),
  );
  if (anterior?.estado === "cerrada")
    throw new NoEncontrada(`El tiquete ${texto} ya tiene salida registrada`);
  if (anterior?.estado === "anulada") throw new NoEncontrada(`El tiquete ${texto} está anulado`);
  throw new NoEncontrada(`No hay ningún vehículo dentro con placa o tiquete ${texto}`);
}

/** Tarifa que regía para el tipo de vehículo en la fecha dada. */
export async function tarifaVigente(tipoVehiculoId: string, fecha: string) {
  const [t] = await consultar(
    db
      .selectFrom("tarifas")
      .selectAll()
      .where("tipo_vehiculo_id", "=", tipoVehiculoId)
      .where("vigente_desde", "<=", fecha)
      .where((eb) => eb.or([eb("vigente_hasta", "is", null), eb("vigente_hasta", ">", fecha)]))
      .orderBy("vigente_desde", "desc")
      .limit(1),
  );
  return t ?? null;
}

/**
 * Mensualidad vigente de la placa en la fecha, si tiene. Solo cuenta si es del mismo tipo de
 * vehículo: una placa de moto con mensualidad no entra gratis registrada como carro.
 */
export async function mensualidadVigente(placa: string, tipoVehiculoId: string, fecha: string) {
  const [s] = await consultar(
    db
      .selectFrom("suscripciones as s")
      .innerJoin("vehiculos as v", "v.id", "s.vehiculo_id")
      .select(["s.id", "s.fin"])
      .where("v.placa", "=", placa)
      .where("v.tipo_vehiculo_id", "=", tipoVehiculoId)
      .where("s.estado", "=", "vigente")
      .where("s.inicio", "<=", fecha)
      .where("s.fin", ">", fecha)
      .orderBy("s.fin", "desc")
      .limit(1),
  );
  return s ?? null;
}

/** Tipo de vehículo con el que ya se conoce la placa (vehículos de mensualidad o visitas anteriores). */
export async function tipoConocido(placa: string): Promise<string | null> {
  const [v] = await consultar(
    db.selectFrom("vehiculos").select("tipo_vehiculo_id").where("placa", "=", placa),
  );
  if (v) return v.tipo_vehiculo_id;
  const [e] = await consultar(
    db
      .selectFrom("estadias")
      .select("tipo_vehiculo_id")
      .where("placa", "=", placa)
      .orderBy("entrada_en", "desc")
      .limit(1),
  );
  return e?.tipo_vehiculo_id ?? null;
}

export interface NuevaEntrada {
  placa: string;
  tipo_vehiculo_id: string;
}

export async function registrarEntrada(sesion: Sesion | null, turnoId: string, entrada: NuevaEntrada) {
  const s = exigir(sesion, "operar");
  const [tipo] = await consultar(
    db.selectFrom("tipos_vehiculo").select("nombre").where("id", "=", entrada.tipo_vehiculo_id),
  );
  if (!tipo) throw new Error("El tipo de vehículo no existe");
  const errorPlaca = validarPlacaParaTipo(entrada.placa, tipo.nombre);
  if (errorPlaca) throw new Error(errorPlaca);
  const id = nuevoId();
  const ahora = ahoraIso();
  const [tarifa, mensualidad] = await Promise.all([
    tarifaVigente(entrada.tipo_vehiculo_id, ahora),
    mensualidadVigente(entrada.placa, entrada.tipo_vehiculo_id, ahora),
  ]);
  const sentencias = [
    db
      .insertInto("estadias")
      .columns([
        "id",
        "consecutivo",
        "placa",
        "tipo_vehiculo_id",
        "tarifa_id",
        "suscripcion_id",
        "entrada_en",
        "estado",
        "turno_entrada_id",
        "usuario_entrada_id",
      ])
      .expression(
        desdeConsecutivo("tiquete").select((eb) => [
          eb.val(id).as("id"),
          numeroFormateado().as("consecutivo"),
          eb.val(entrada.placa).as("placa"),
          eb.val(entrada.tipo_vehiculo_id).as("tipo_vehiculo_id"),
          eb.val(tarifa?.id ?? null).as("tarifa_id"),
          eb.val(mensualidad?.id ?? null).as("suscripcion_id"),
          eb.val(ahora).as("entrada_en"),
          eb.val("abierta").as("estado"),
          eb.val(turnoId).as("turno_entrada_id"),
          eb.val(s.usuario_id).as("usuario_entrada_id"),
        ]),
      ),
    avanzarConsecutivo("tiquete"),
    registroAuditoria(s, "registrar_entrada", "estadias", id, entrada),
  ];
  try {
    await enTransaccion(sentencias);
  } catch (e) {
    if (String(e).includes("estadias.placa"))
      throw new Error(`El vehículo ${entrada.placa} ya está dentro del parqueadero`, { cause: e });
    throw e;
  }
  return obtenerEstadia(id);
}

export interface Liquidacion {
  salida_en: string;
  detalle: DetalleCobro;
  tarifa_id: string | null;
  suscripcion_id: string | null;
}

/**
 * Calcula cuánto debe pagar el vehículo si sale ahora. La tarifa es la que regía cuando
 * entró; si en ese momento no había, la vigente al salir.
 */
export async function liquidar(e: Estadia, salidaEn = ahoraIso()): Promise<Liquidacion> {
  const [tarifaEntrada, tarifaSalida, mensualidad] = await Promise.all([
    e.tarifa_id ? consultar(db.selectFrom("tarifas").selectAll().where("id", "=", e.tarifa_id)) : [],
    e.tarifa_id ? null : tarifaVigente(e.tipo_vehiculo_id, salidaEn),
    mensualidadVigente(e.placa, e.tipo_vehiculo_id, salidaEn),
  ]);
  const tarifa = tarifaEntrada[0] ?? tarifaSalida ?? null;
  const detalle = calcularCobro({
    entrada: e.entrada_en,
    salida: salidaEn,
    tarifa,
    mensualidadVigente: !!mensualidad,
  });
  return {
    salida_en: salidaEn,
    detalle,
    tarifa_id: tarifa?.id ?? null,
    suscripcion_id: mensualidad?.id ?? null,
  };
}

export interface Cobro {
  medio_pago_id: string;
  /** Efectivo entregado por el cliente; null si no fue en efectivo o no se indicó. */
  recibido: number | null;
}

export async function registrarSalida(
  sesion: Sesion | null,
  turnoId: string,
  estadia: Pick<Estadia, "id">,
  l: Liquidacion,
  cobro: Cobro,
) {
  const s = exigir(sesion, "operar");
  const total = l.detalle.total;
  if (cobro.recibido != null && cobro.recibido < total) throw new Error("El efectivo recibido no alcanza");
  const pagoId = nuevoId();
  await enTransaccion([
    db
      .updateTable("estadias")
      .set({
        estado: "cerrada",
        salida_en: l.salida_en,
        minutos: l.detalle.minutos,
        valor: total,
        detalle_cobro: JSON.stringify(l.detalle),
        tarifa_id: l.tarifa_id,
        suscripcion_id: l.suscripcion_id,
        turno_salida_id: turnoId,
        usuario_salida_id: s.usuario_id,
      })
      .where("id", "=", estadia.id),
    // Sin valor a pagar (gracia o mensualidad) no hay recibo de pago.
    ...(total > 0
      ? [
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
              "estadia_id",
              "recibido",
            ])
            .expression(
              desdeConsecutivo("recibo").select((eb) => [
                eb.val(pagoId).as("id"),
                numeroFormateado().as("consecutivo_recibo"),
                eb.val(l.salida_en).as("fecha"),
                eb.val("estadia").as("concepto"),
                eb.val(total).as("valor"),
                eb.val("valido").as("estado"),
                eb.val(turnoId).as("turno_id"),
                eb.val(s.usuario_id).as("usuario_id"),
                eb.val(cobro.medio_pago_id).as("medio_pago_id"),
                eb.val(estadia.id).as("estadia_id"),
                eb.val(cobro.recibido).as("recibido"),
              ]),
            ),
          avanzarConsecutivo("recibo"),
        ]
      : []),
    registroAuditoria(s, "registrar_salida", "estadias", estadia.id, {
      valor: total,
      medio_pago_id: total > 0 ? cobro.medio_pago_id : null,
    }),
  ]);
  return obtenerEstadia(estadia.id);
}

export async function obtenerTarifa(id: string) {
  const [t] = await consultar(db.selectFrom("tarifas").selectAll().where("id", "=", id));
  return t ?? null;
}
