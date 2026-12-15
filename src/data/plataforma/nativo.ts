/**
 * Puente con la capa nativa (Rust). Son los únicos comandos que existen;
 * todo lo demás se arma en TypeScript.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Linea } from "@/core/impresion/documento";
import type { Conexion, PaginaCodigos } from "@/core/impresion/configuracion";
import type { Rol, Sesion } from "@/core/permisos";

export type ValorSql = string | number | boolean | null;
export type Fila = Record<string, ValorSql>;

export interface SentenciaSql {
  sql: string;
  params: readonly unknown[];
}

export interface ResultadoSentencia {
  filas: Fila[];
  cambios: number;
}

export interface EstadoBase {
  ruta: string;
  version_sqlite: string;
  migraciones: string[];
}

export interface ImpresorasDisponibles {
  usb: { ruta: string; descripcion: string }[];
  spooler: string[];
}

export interface TrabajoImpresion {
  conexion: Conexion;
  pagina_codigos: PaginaCodigos;
  numero_pagina_codigos: number;
  lineas: Linea[];
}

export interface NuevoUsuario {
  nombre: string;
  usuario: string;
  clave: string;
  rol: Rol;
}

export interface CambiosUsuario {
  id: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export const enEscritorio = isTauri;

export const nativo = {
  consultar: (sql: string, params: readonly unknown[] = []) => invoke<Fila[]>("consultar", { sql, params }),
  transaccion: (sentencias: SentenciaSql[]) => invoke<ResultadoSentencia[]>("transaccion", { sentencias }),
  /** La autoriza un administrador con su usuario y clave; corre a su nombre. */
  transaccionAutorizada: (sentencias: SentenciaSql[], usuario: string, clave: string) =>
    invoke<ResultadoSentencia[]>("transaccion_autorizada", { sentencias, usuario, clave }),
  estadoBase: () => invoke<EstadoBase>("estado_base"),
  /** Guarda en Descargas\\PlacaBlanca (sin sobrescribir) y devuelve la ruta final. */
  guardarExportacion: (nombre: string, contenido: Uint8Array) =>
    invoke<string>("guardar_exportacion", { nombre, contenido: Array.from(contenido) }),
  abrirExportacion: (ruta: string) => invoke<void>("abrir_exportacion", { ruta }),
  imprimir: (trabajo: TrabajoImpresion) => invoke<number>("imprimir", { trabajo }),
  listarImpresoras: () => invoke<ImpresorasDisponibles>("listar_impresoras"),

  // Sesión y usuarios: las claves solo viajan hacia Rust, nunca vuelven.
  hayUsuarios: () => invoke<boolean>("hay_usuarios"),
  crearPrimerAdmin: (usuario: NuevoUsuario) => invoke<Sesion>("crear_primer_admin", { usuario }),
  iniciarSesion: (usuario: string, clave: string) => invoke<Sesion>("iniciar_sesion", { usuario, clave }),
  cerrarSesion: () => invoke<void>("cerrar_sesion"),
  sesionActual: () => invoke<Sesion | null>("sesion_actual"),
  crearUsuario: (usuario: NuevoUsuario) => invoke<Sesion>("crear_usuario", { usuario }),
  actualizarUsuario: (cambios: CambiosUsuario) => invoke<void>("actualizar_usuario", { cambios }),
  cambiarClave: (usuarioId: string, claveNueva: string, claveActual?: string) =>
    invoke<void>("cambiar_clave", { usuarioId, claveActual: claveActual ?? null, claveNueva }),
};
