/**
 * Consultas de React Query compartidas por varios módulos. Las claves viven en un solo
 * lugar para que invalidar después de guardar sea consistente.
 */
import { useQuery } from "@tanstack/react-query";
import { enEscritorio, nativo } from "@/data/plataforma/nativo";
import { listarMediosPago, listarTiposVehiculo } from "@/data/repositorios/catalogos";
import { listarMensualidades, listarPlanes } from "@/data/repositorios/mensualidades";
import { obtenerOcupacion, obtenerParqueadero } from "@/data/repositorios/parqueadero";

export const claves = {
  parqueadero: ["parqueadero"] as const,
  ocupacion: ["ocupacion"] as const,
  estadoBase: ["estado-base"] as const,
  impresoras: ["impresoras"] as const,
  tipos: ["tipos-vehiculo"] as const,
  medios: ["medios-pago"] as const,
  planes: ["planes-mensualidad"] as const,
  mensualidades: ["mensualidades"] as const,
};

export const useTiposVehiculo = () =>
  useQuery({ queryKey: claves.tipos, queryFn: listarTiposVehiculo, enabled: enEscritorio() });

export const useMediosPago = () =>
  useQuery({ queryKey: claves.medios, queryFn: listarMediosPago, enabled: enEscritorio() });

export const useParqueadero = () =>
  useQuery({ queryKey: claves.parqueadero, queryFn: obtenerParqueadero, enabled: enEscritorio() });

export const useOcupacion = () =>
  useQuery({ queryKey: claves.ocupacion, queryFn: obtenerOcupacion, enabled: enEscritorio() });

export const useEstadoBase = () =>
  useQuery({ queryKey: claves.estadoBase, queryFn: nativo.estadoBase, enabled: enEscritorio() });

export const useImpresorasDisponibles = () =>
  useQuery({ queryKey: claves.impresoras, queryFn: nativo.listarImpresoras, enabled: enEscritorio() });

export const usePlanes = () =>
  useQuery({ queryKey: claves.planes, queryFn: listarPlanes, enabled: enEscritorio() });

export const useMensualidades = () =>
  useQuery({ queryKey: claves.mensualidades, queryFn: () => listarMensualidades(), enabled: enEscritorio() });
