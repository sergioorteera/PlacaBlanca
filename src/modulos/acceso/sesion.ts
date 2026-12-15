/** Estado de la sesión en la interfaz. La fuente de verdad es la capa nativa. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Sesion } from "@/core/permisos";
import { type NuevoUsuario, enEscritorio, nativo } from "@/data/plataforma/nativo";

export const clavesSesion = {
  sesion: ["sesion"] as const,
  hayUsuarios: ["hay-usuarios"] as const,
};

export function useSesionConsulta() {
  return useQuery({ queryKey: clavesSesion.sesion, queryFn: nativo.sesionActual, enabled: enEscritorio() });
}

/** La sesión abierta, o null. */
export function useSesion(): Sesion | null {
  return useSesionConsulta().data ?? null;
}

export function useHayUsuarios() {
  return useQuery({
    queryKey: clavesSesion.hayUsuarios,
    queryFn: nativo.hayUsuarios,
    enabled: enEscritorio(),
  });
}

export function useIniciarSesion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ usuario, clave }: { usuario: string; clave: string }) =>
      nativo.iniciarSesion(usuario, clave),
    onSuccess: (s) => qc.setQueryData(clavesSesion.sesion, s),
  });
}

export function useCrearPrimerAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (u: NuevoUsuario) => nativo.crearPrimerAdmin(u),
    onSuccess: (s) => {
      qc.setQueryData(clavesSesion.hayUsuarios, true);
      qc.setQueryData(clavesSesion.sesion, s);
    },
  });
}

export function useCerrarSesion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => nativo.cerrarSesion(),
    onSuccess: () => {
      qc.setQueryData(clavesSesion.sesion, null);
      // Se descarta lo cargado por el usuario anterior. No se usa qc.clear(): dejaría a los
      // componentes montados mirando una sesión vieja.
      qc.removeQueries({
        predicate: (q) =>
          q.queryKey[0] !== clavesSesion.sesion[0] && q.queryKey[0] !== clavesSesion.hayUsuarios[0],
      });
    },
  });
}
