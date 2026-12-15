/** Arma el Excel de contabilidad del periodo y lo guarda en Descargas\PlacaBlanca. */
import { hojasContabilidad, nombreArchivo } from "@/core/contabilidad/libro";
import type { Rango } from "@/core/contabilidad/periodos";
import { crearLibro } from "@/core/exportar/xlsx";
import { ahoraIso, formatearFechaHora } from "@/core/fechas";
import type { Sesion } from "@/core/permisos";
import { nativo } from "@/data/plataforma/nativo";
import { listarGastos } from "@/data/repositorios/gastos";
import { obtenerParqueadero } from "@/data/repositorios/parqueadero";
import { cierresDelPeriodo, detalleIngresos, obtenerReporte } from "@/data/repositorios/reportes";

export async function exportarContabilidad(sesion: Sesion | null, r: Rango): Promise<string> {
  const [parqueadero, reporte, ingresos, gastos, cierres] = await Promise.all([
    obtenerParqueadero(),
    obtenerReporte(sesion, r),
    detalleIngresos(sesion, r),
    listarGastos(r),
    cierresDelPeriodo(sesion, r),
  ]);
  const nombre = parqueadero.nombre;
  const libro = crearLibro(
    hojasContabilidad({
      parqueadero: nombre,
      generado: formatearFechaHora(ahoraIso()),
      reporte,
      ingresos,
      gastos,
      cierres,
    }),
  );
  return nativo.guardarExportacion(nombreArchivo(nombre, r), libro);
}
