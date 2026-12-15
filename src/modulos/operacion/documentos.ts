/**
 * Arma e imprime los documentos de la operación. Si no hay impresora o falla, la operación
 * ya quedó guardada: se avisa y el documento se puede ver en pantalla y reimprimir.
 */
import { useState } from "react";
import { resumenTarifa } from "@/core/configuracion/esquemas";
import { formatearPesos } from "@/core/dinero";
import type { Linea } from "@/core/impresion/documento";
import type { DetalleCobro } from "@/core/operacion/cobro";
import { plantillaCierre, plantillaRecibo, plantillaTiquete } from "@/core/operacion/documentos";
import type { Sesion } from "@/core/permisos";
import { type Estadia, obtenerTarifa } from "@/data/repositorios/estadias";
import { imprimirDocumento } from "@/data/repositorios/impresiones";
import type { Parqueadero } from "@/data/repositorios/parqueadero";
import type { ResumenTurno } from "@/data/repositorios/turnos";
import { obtenerTurno } from "@/data/repositorios/turnos";
import { mensajeError } from "@/ui/componentes";

export async function lineasTiquete(p: Parqueadero, e: Estadia, esCopia = false): Promise<Linea[]> {
  const tarifa = e.tarifa_id ? await obtenerTarifa(e.tarifa_id) : null;
  return plantillaTiquete(p, p.ancho_papel, {
    consecutivo: e.consecutivo,
    placa: e.placa,
    tipo_vehiculo: e.tipo_vehiculo,
    entrada_en: e.entrada_en,
    tarifa: tarifa ? resumenTarifa(tarifa, formatearPesos) : null,
    mensualidad: !!e.suscripcion_id,
    esCopia,
  });
}

export function lineasRecibo(p: Parqueadero, e: Estadia, esCopia = false): Linea[] {
  if (!e.salida_en || e.valor == null || !e.detalle_cobro) throw new Error("La estadía no tiene salida");
  const detalle = JSON.parse(e.detalle_cobro) as DetalleCobro;
  return plantillaRecibo(p, p.ancho_papel, {
    consecutivo_recibo: e.consecutivo_recibo,
    consecutivo: e.consecutivo,
    placa: e.placa,
    tipo_vehiculo: e.tipo_vehiculo,
    entrada_en: e.entrada_en,
    salida_en: e.salida_en,
    minutos: detalle.minutos,
    lineas: detalle.lineas,
    total: e.valor,
    medio_pago: e.medio_pago,
    recibido: e.recibido,
    cajero: e.cajero_salida,
    esCopia,
  });
}

/** `ciego`: sin esperado ni diferencia, para el cierre que imprime el cajero. */
export async function lineasCierre(
  p: Parqueadero,
  turnoId: string,
  resumen: ResumenTurno,
  { esCopia = false, ciego = false }: { esCopia?: boolean; ciego?: boolean } = {},
) {
  const t = await obtenerTurno(turnoId);
  if (t.estado !== "cerrado" || !t.cerrado_en || !t.consecutivo_cierre)
    throw new Error("El turno no está cerrado");
  return plantillaCierre(p, p.ancho_papel, {
    consecutivo_cierre: t.consecutivo_cierre,
    cajero: t.cajero,
    abierto_en: t.abierto_en,
    cerrado_en: t.cerrado_en,
    base_inicial: t.base_inicial,
    porMedio: resumen.porMedio,
    total: resumen.total,
    entradas: resumen.entradas,
    salidas: resumen.salidas,
    efectivo_esperado: t.efectivo_esperado ?? 0,
    efectivo_contado: t.efectivo_contado ?? 0,
    diferencia: t.diferencia ?? 0,
    ciego,
    arqueo: t.arqueo ? (JSON.parse(t.arqueo) as Record<string, number>) : null,
    cerradoPor: t.cerrado_por_nombre,
    esCopia,
  });
}

export interface DocumentoMostrado {
  titulo: string;
  lineas: Linea[];
  /** Resultado de la impresión: null si se imprimió, o el motivo por el que no. */
  problema: string | null;
}

/** Imprime y recuerda el último documento para mostrarlo en pantalla. */
export function useDocumentos(sesion: Sesion | null) {
  const [ultimo, setUltimo] = useState<DocumentoMostrado | null>(null);

  async function imprimir(
    p: Parqueadero,
    titulo: string,
    lineas: Linea[],
    doc: { tipo: "tiquete" | "recibo" | "cierre"; id: string; esCopia?: boolean },
  ) {
    let problema: string | null = null;
    if (p.impresora_conexion === "ninguna") problema = "No hay impresora configurada";
    else {
      try {
        await imprimirDocumento(p, lineas, { ...doc, usuarioId: sesion?.usuario_id });
      } catch (e) {
        problema = mensajeError(e);
      }
    }
    setUltimo({ titulo, lineas, problema });
    return problema;
  }

  return { ultimo, imprimir };
}
