import type { DatosParqueaderoForm } from "@/core/configuracion/esquemas";
import type { ConfigImpresora } from "@/core/impresion/configuracion";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";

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
