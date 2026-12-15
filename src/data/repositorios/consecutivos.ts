/**
 * Consecutivos de tiquetes, recibos y cierres. El número se toma y se avanza dentro de la
 * misma transacción que crea el documento (BEGIN IMMEDIATE), así nunca se repite ni se salta.
 */
import { sql } from "kysely";
import { db } from "@/data/base/sql";

export type NombreConsecutivo = "tiquete" | "recibo" | "cierre";

/** El siguiente número formateado, por ejemplo T000123. Se usa sobre `desdeConsecutivo`. */
export const numeroFormateado = () => sql<string>`prefijo || printf('%06d', siguiente)`;

/** Fila del consecutivo, para armar un INSERT ... SELECT que toma el número en la misma sentencia. */
export function desdeConsecutivo(nombre: NombreConsecutivo) {
  return db.selectFrom("consecutivos").where("nombre", "=", nombre);
}

/** Subconsulta con el siguiente número, para usar como valor de una columna. */
export function siguienteNumero(nombre: NombreConsecutivo) {
  return desdeConsecutivo(nombre).select(numeroFormateado().as("numero"));
}

export function avanzarConsecutivo(nombre: NombreConsecutivo) {
  return db
    .updateTable("consecutivos")
    .set((eb) => ({ siguiente: eb("siguiente", "+", 1) }))
    .where("nombre", "=", nombre);
}
