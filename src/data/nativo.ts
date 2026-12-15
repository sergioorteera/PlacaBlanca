/**
 * Puente con la capa nativa (Rust). Son los únicos comandos que existen;
 * todo lo demás se arma en TypeScript.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Linea } from "../core/impresion/documento";
import type { Conexion, PaginaCodigos } from "../core/impresion/configuracion";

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

export const enEscritorio = isTauri;

export const nativo = {
  consultar: (sql: string, params: readonly unknown[] = []) =>
    invoke<Fila[]>("consultar", { sql, params }),
  transaccion: (sentencias: SentenciaSql[]) =>
    invoke<ResultadoSentencia[]>("transaccion", { sentencias }),
  estadoBase: () => invoke<EstadoBase>("estado_base"),
  imprimir: (trabajo: TrabajoImpresion) => invoke<number>("imprimir", { trabajo }),
  listarImpresoras: () => invoke<ImpresorasDisponibles>("listar_impresoras"),
};
