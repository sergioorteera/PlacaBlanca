import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { enEscritorio } from "@/data/plataforma/nativo";
import { listarVehiculosDentro } from "@/data/repositorios/estadias";
import { obtenerTurnoAbierto, resumenTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { claves } from "@/modulos/parqueadero/consultas";

export const clavesOperacion = {
  turno: (usuarioId: string | undefined) => ["turno-abierto", usuarioId] as const,
  dentro: ["vehiculos-dentro"] as const,
  resumen: (turnoId: string | undefined) => ["resumen-turno", turnoId] as const,
};

/** Turno abierto del usuario de la sesión, o null. */
export function useTurnoAbierto() {
  const sesion = useSesion();
  return useQuery({
    queryKey: clavesOperacion.turno(sesion?.usuario_id),
    queryFn: () => obtenerTurnoAbierto(sesion!.usuario_id),
    enabled: enEscritorio() && !!sesion,
  });
}

export function useVehiculosDentro() {
  return useQuery({
    queryKey: clavesOperacion.dentro,
    queryFn: listarVehiculosDentro,
    enabled: enEscritorio(),
  });
}

export function useResumenTurno(turnoId: string | undefined) {
  return useQuery({
    queryKey: clavesOperacion.resumen(turnoId),
    queryFn: () => resumenTurno(turnoId!),
    enabled: enEscritorio() && !!turnoId,
  });
}

/** Después de una entrada o salida cambian la ocupación, la lista y el resumen del turno. */
export function useRefrescarOperacion() {
  const qc = useQueryClient();
  return () => {
    for (const k of [claves.ocupacion, clavesOperacion.dentro, ["resumen-turno"], ["turno-abierto"]])
      void qc.invalidateQueries({ queryKey: k });
  };
}

/** La hora actual, actualizada cada `cadaMs`, para mostrar tiempos que avanzan. */
export function useAhora(cadaMs = 30_000): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(id);
  }, [cadaMs]);
  return ahora;
}
