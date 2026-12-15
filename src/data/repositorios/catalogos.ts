/** Tipos de vehículo y medios de pago. No se borran: se desactivan. */
import type { MedioPagoForm, TipoVehiculoForm } from "@/core/configuracion/esquemas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";

const comoBool = (b: boolean) => (b ? 1 : 0) as 0 | 1;

export function listarTiposVehiculo() {
  return consultar(db.selectFrom("tipos_vehiculo").selectAll().orderBy("activo", "desc").orderBy("nombre"));
}
export type TipoVehiculo = Awaited<ReturnType<typeof listarTiposVehiculo>>[number];

export async function guardarTipoVehiculo(sesion: Sesion | null, id: string | null, t: TipoVehiculoForm) {
  const s = exigir(sesion, "configurar");
  const valores = { nombre: t.nombre, cupos: t.cupos, activo: comoBool(t.activo) };
  const nuevo = id ?? nuevoId();
  await enTransaccion([
    id
      ? db.updateTable("tipos_vehiculo").set(valores).where("id", "=", id)
      : db.insertInto("tipos_vehiculo").values({ id: nuevo, ...valores }),
    registroAuditoria(s, id ? "actualizar_tipo_vehiculo" : "crear_tipo_vehiculo", "tipos_vehiculo", nuevo, t),
  ]);
}

export function listarMediosPago() {
  return consultar(db.selectFrom("medios_pago").selectAll().orderBy("activo", "desc").orderBy("nombre"));
}
export type MedioPago = Awaited<ReturnType<typeof listarMediosPago>>[number];

export async function guardarMedioPago(sesion: Sesion | null, id: string | null, m: MedioPagoForm) {
  const s = exigir(sesion, "configurar");
  const valores = { nombre: m.nombre, es_efectivo: comoBool(m.es_efectivo), activo: comoBool(m.activo) };
  const nuevo = id ?? nuevoId();
  await enTransaccion([
    id
      ? db.updateTable("medios_pago").set(valores).where("id", "=", id)
      : db.insertInto("medios_pago").values({ id: nuevo, ...valores }),
    registroAuditoria(s, id ? "actualizar_medio_pago" : "crear_medio_pago", "medios_pago", nuevo, m),
  ]);
}
