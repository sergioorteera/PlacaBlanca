import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import type { Sesion } from "@/core/permisos";
import { db } from "@/data/base/sql";

/** Fila de auditoría para incluir en la misma transacción del cambio que registra. */
export function registroAuditoria(
  sesion: Sesion,
  accion: string,
  entidad: string,
  entidadId: string | null,
  datos?: unknown,
) {
  return db.insertInto("auditoria").values({
    id: nuevoId(),
    fecha: ahoraIso(),
    accion,
    entidad,
    entidad_id: entidadId,
    datos: datos === undefined ? null : JSON.stringify(datos),
    usuario_id: sesion.usuario_id,
  });
}
