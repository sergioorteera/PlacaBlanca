/**
 * Tarifas con vigencia: cambiar un precio nunca edita la tarifa anterior. Se cierra
 * (vigente_hasta) y se crea una nueva, así las estadías ya cobradas conservan la suya.
 */
import type { TarifaForm } from "@/core/configuracion/esquemas";
import { nuevoId } from "@/core/ids";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar, enTransaccion } from "@/data/base/sql";
import { registroAuditoria } from "./auditoria";

export function listarTarifas() {
  return consultar(
    db
      .selectFrom("tarifas")
      .innerJoin("tipos_vehiculo", "tipos_vehiculo.id", "tarifas.tipo_vehiculo_id")
      .selectAll("tarifas")
      .select("tipos_vehiculo.nombre as tipo_vehiculo")
      .orderBy("tipos_vehiculo.nombre")
      .orderBy("tarifas.vigente_desde", "desc"),
  );
}
export type Tarifa = Awaited<ReturnType<typeof listarTarifas>>[number];

/** Convierte el formulario en la fila de la tabla. */
export function filaTarifa(t: TarifaForm, id: string) {
  return {
    id,
    tipo_vehiculo_id: t.tipo_vehiculo_id,
    modalidad: t.modalidad,
    valor_minuto: t.valor_minuto,
    valor_hora: t.valor_hora,
    minutos_fraccion: t.minutos_fraccion,
    valor_fraccion: t.valor_fraccion,
    horas_plena: t.horas_plena,
    valor_plena: t.valor_plena,
    minutos_gracia: t.minutos_gracia,
    cobro_minimo: t.cobro_minimo,
    tope_dia: t.tope_dia,
    valor_nocturno: t.nocturna ? t.valor_nocturno : null,
    hora_inicio_nocturno: t.nocturna ? t.hora_inicio_nocturno : null,
    hora_fin_nocturno: t.nocturna ? t.hora_fin_nocturno : null,
    redondeo: t.redondeo,
    vigente_desde: t.vigente_desde,
    vigente_hasta: null,
  };
}

/** Sentencias para publicar una tarifa: cierra la vigente del tipo y crea la nueva. */
export function sentenciasNuevaTarifa(t: TarifaForm, id: string) {
  return [
    db
      .updateTable("tarifas")
      .set({ vigente_hasta: t.vigente_desde })
      .where("tipo_vehiculo_id", "=", t.tipo_vehiculo_id)
      .where("vigente_hasta", "is", null),
    db.insertInto("tarifas").values(filaTarifa(t, id)),
  ];
}

export async function publicarTarifa(sesion: Sesion | null, t: TarifaForm) {
  const s = exigir(sesion, "configurar");
  const id = nuevoId();
  await enTransaccion([
    ...sentenciasNuevaTarifa(t, id),
    registroAuditoria(s, "publicar_tarifa", "tarifas", id, t),
  ]);
}
