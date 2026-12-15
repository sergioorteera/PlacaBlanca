/** Consultas de React Query de contabilidad. */
import { useQuery } from "@tanstack/react-query";
import type { Rango } from "@/core/contabilidad/periodos";
import { enEscritorio } from "@/data/plataforma/nativo";
import { listarCategorias, listarGastos } from "@/data/repositorios/gastos";
import { obtenerReporte } from "@/data/repositorios/reportes";
import { useSesion } from "@/modulos/acceso/sesion";

export const clavesContabilidad = {
  categorias: ["categorias-gasto"] as const,
  gastos: ["gastos"] as const,
  reporte: ["reporte"] as const,
};

export const useCategorias = () =>
  useQuery({ queryKey: clavesContabilidad.categorias, queryFn: listarCategorias, enabled: enEscritorio() });

export const useGastos = (r: Rango) =>
  useQuery({
    queryKey: [...clavesContabilidad.gastos, r.desde, r.hasta],
    queryFn: () => listarGastos(r),
    enabled: enEscritorio(),
  });

export function useReporte(r: Rango) {
  const sesion = useSesion();
  return useQuery({
    queryKey: [...clavesContabilidad.reporte, r.desde, r.hasta],
    queryFn: () => obtenerReporte(sesion, r),
    enabled: enEscritorio(),
  });
}
