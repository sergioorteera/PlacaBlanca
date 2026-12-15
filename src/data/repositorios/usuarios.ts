/**
 * Usuarios. Crear, editar y cambiar claves pasa por comandos de Rust (la clave se protege
 * con Argon2 allá); aquí solo se listan, sin el hash.
 */
import { type Sesion, exigir } from "@/core/permisos";
import type { NuevoUsuarioForm } from "@/core/configuracion/esquemas";
import { db, consultar } from "@/data/base/sql";
import { type CambiosUsuario, nativo } from "@/data/plataforma/nativo";

export function listarUsuarios(sesion: Sesion | null) {
  exigir(sesion, "gestionar_usuarios");
  return consultar(
    db
      .selectFrom("usuarios")
      .select(["id", "nombre", "usuario", "rol", "activo", "creado_en"])
      .orderBy("activo", "desc")
      .orderBy("nombre"),
  );
}
export type Usuario = Awaited<ReturnType<typeof listarUsuarios>>[number];

export function crearUsuario(sesion: Sesion | null, u: NuevoUsuarioForm) {
  exigir(sesion, "gestionar_usuarios");
  return nativo.crearUsuario(u);
}

export function actualizarUsuario(sesion: Sesion | null, cambios: CambiosUsuario) {
  exigir(sesion, "gestionar_usuarios");
  return nativo.actualizarUsuario(cambios);
}

export function restablecerClave(sesion: Sesion | null, usuarioId: string, claveNueva: string) {
  exigir(sesion, "gestionar_usuarios");
  return nativo.cambiarClave(usuarioId, claveNueva);
}

export function cambiarMiClave(sesion: Sesion | null, claveActual: string, claveNueva: string) {
  if (!sesion) throw new Error("Debe iniciar sesión");
  return nativo.cambiarClave(sesion.usuario_id, claveNueva, claveActual);
}
