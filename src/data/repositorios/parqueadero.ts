import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import type { ConfigImpresora } from "@/core/impresion/configuracion";
import { db, consultar, enTransaccion } from "@/data/base/sql";

export async function obtenerParqueadero() {
  const [fila] = await consultar(db.selectFrom("parqueadero").selectAll().limit(1));
  if (!fila) throw new Error("La base no tiene los datos del parqueadero");
  return fila;
}

export type Parqueadero = Awaited<ReturnType<typeof obtenerParqueadero>>;

export async function obtenerOcupacion() {
  return consultar(db.selectFrom("v_ocupacion").selectAll().orderBy("nombre"));
}

/** Guarda la impresora y deja el cambio en auditoría, en una sola transacción. */
export async function guardarImpresora(c: ConfigImpresora) {
  const parqueadero = await obtenerParqueadero();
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
      .where("id", "=", parqueadero.id),
    db.insertInto("auditoria").values({
      id: nuevoId(),
      fecha: ahoraIso(),
      accion: "configurar_impresora",
      entidad: "parqueadero",
      entidad_id: parqueadero.id,
      datos: JSON.stringify(c),
      usuario_id: null,
    }),
  ]);
}
