import { type DatosAsistente, esquemaAsistente, tarifaDelAsistente } from "@/core/configuracion/asistente";
import type { DatosParqueaderoForm } from "@/core/configuracion/esquemas";
import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import type { ConfigImpresora } from "@/core/impresion/configuracion";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";
import { sentenciasNuevaTarifa } from "./tarifas";

export async function obtenerParqueadero() {
  const [fila] = await consultar(db.selectFrom("parqueadero").selectAll().limit(1));
  if (!fila) throw new Error("La base no tiene los datos del parqueadero");
  return fila;
}

export type Parqueadero = Awaited<ReturnType<typeof obtenerParqueadero>>;

export async function obtenerOcupacion() {
  return consultar(db.selectFrom("v_ocupacion").selectAll().orderBy("nombre"));
}

export async function guardarDatosParqueadero(sesion: Sesion | null, datos: DatosParqueaderoForm) {
  const s = exigir(sesion, "configurar");
  const p = await obtenerParqueadero();
  await enTransaccion([
    db.updateTable("parqueadero").set(datos).where("id", "=", p.id),
    registroAuditoria(s, "configurar_parqueadero", "parqueadero", p.id, datos),
  ]);
}

/** Guarda la impresora y deja el cambio en auditoría, en una sola transacción. */
export async function guardarImpresora(sesion: Sesion | null, c: ConfigImpresora) {
  const s = exigir(sesion, "configurar");
  const p = await obtenerParqueadero();
  await enTransaccion([
    db
      .updateTable("parqueadero")
      .set({
        impresora_conexion: c.conexion,
        impresora_destino: c.destino,
        ancho_papel: c.anchoPapel,
        pagina_codigos: c.paginaCodigos,
        numero_pagina_codigos: c.numeroPaginaCodigos,
      })
      .where("id", "=", p.id),
    registroAuditoria(s, "configurar_impresora", "parqueadero", p.id, c),
  ]);
}

/** Carpeta adicional para las copias de seguridad; "" para quitarla. */
export async function guardarCarpetaCopias(sesion: Sesion | null, carpeta: string) {
  const s = exigir(sesion, "configurar");
  const p = await obtenerParqueadero();
  await enTransaccion([
    db.updateTable("parqueadero").set({ carpeta_copias: carpeta.trim() }).where("id", "=", p.id),
    registroAuditoria(s, "configurar_copias", "parqueadero", p.id, { carpeta: carpeta.trim() }),
  ]);
}

/**
 * Termina el asistente de primer uso en una sola transacción: datos del parqueadero, tipos
 * de vehículo (los que no se reciben quedan inactivos) y una tarifa por cada tipo que se recibe.
 */
export async function completarAsistente(sesion: Sesion | null, datos: DatosAsistente) {
  const s = exigir(sesion, "configurar");
  const d = esquemaAsistente.parse(datos);
  const p = await obtenerParqueadero();
  const desde = ahoraIso();
  await enTransaccion([
    db
      .updateTable("parqueadero")
      .set({
        nombre: d.nombre,
        nit: d.nit,
        direccion: d.direccion,
        telefono: d.telefono,
        asistente_completado: 1,
      })
      .where("id", "=", p.id),
    ...d.vehiculos.flatMap((v) => [
      db
        .updateTable("tipos_vehiculo")
        .set(v.recibe ? { cupos: v.cupos, activo: 1 } : { activo: 0 })
        .where("id", "=", v.tipo_vehiculo_id),
      ...(v.recibe ? sentenciasNuevaTarifa(tarifaDelAsistente(v, desde), nuevoId()) : []),
    ]),
    registroAuditoria(s, "asistente_inicial", "parqueadero", p.id, d),
  ]);
}

/** Salta el asistente: todo queda para configurarse después. */
export async function omitirAsistente(sesion: Sesion | null) {
  const s = exigir(sesion, "configurar");
  const p = await obtenerParqueadero();
  await enTransaccion([
    db.updateTable("parqueadero").set({ asistente_completado: 1 }).where("id", "=", p.id),
    registroAuditoria(s, "omitir_asistente", "parqueadero", p.id),
  ]);
}
