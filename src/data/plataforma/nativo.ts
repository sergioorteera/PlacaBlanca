/**
 * Puente con la capa nativa (Rust). Son los únicos comandos que existen;
 * todo lo demás se arma en TypeScript.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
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

export interface Copia {
  nombre: string;
  ruta: string;
  bytes: number;
  fecha_ms: number;
}

export interface CopiaHecha {
  ruta: string;
  /** Ruta en la carpeta adicional (USB o nube), si quedó allí. */
  extra: string | null;
  /** Por qué no quedó en la carpeta adicional. */
  aviso: string | null;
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

  // Copias de seguridad.
  crearCopia: () => invoke<CopiaHecha>("crear_copia"),
  copiaAutomatica: () => invoke<CopiaHecha | null>("copia_automatica"),
  listarCopias: () => invoke<Copia[]>("listar_copias"),
  /** Devuelve la ruta de la copia de seguridad que se hizo antes de restaurar. Cierra la sesión. */
  restaurarCopia: (ruta: string) => invoke<string>("restaurar_copia", { ruta }),
  abrirCarpetaCopias: () => invoke<void>("abrir_carpeta_copias"),

  // Diálogos del sistema para elegir carpetas o archivos. Devuelven null si se cancela.
  elegirCarpeta: async (titulo: string) => {
    const r = await open({ directory: true, title: titulo });
    return typeof r === "string" ? r : null;
  },
  elegirArchivo: async (titulo: string, filtro: { nombre: string; extensiones: string[] }) => {
    const r = await open({
      title: titulo,
      filters: [{ name: filtro.nombre, extensions: filtro.extensiones }],
    });
    return typeof r === "string" ? r : null;
  },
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
