/**
 * Base SQLite en memoria con todas las migraciones, usando el SQLite de Node. Imita lo que
 * hace la capa nativa: registra usuario_sesion() y rol_sesion() para los disparadores y
 * puede hacerse pasar por los comandos `consultar` y `transaccion`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Sesion } from "@/core/permisos";
import type { SentenciaSql } from "@/data/plataforma/nativo";

const carpeta = join(__dirname, "..", "..", "migrations");

export interface BasePrueba {
  base: DatabaseSync;
  /** Usuario que los disparadores ven como dueño de la transacción (null: sin sesión). */
  sesion: Sesion | null;
  consultar(sql: string, params?: readonly unknown[]): Record<string, unknown>[];
  transaccion(sentencias: SentenciaSql[]): { filas: Record<string, unknown>[]; cambios: number }[];
}

export function baseDePrueba(): BasePrueba {
  const base = new DatabaseSync(":memory:");
  base.exec("PRAGMA foreign_keys = ON");
  const estado: BasePrueba = {
    base,
    sesion: null,
    consultar: (sql, params = []) => base.prepare(sql).all(...(params as SQLInputValue[])),
    transaccion: (sentencias) => {
      base.exec("BEGIN IMMEDIATE");
      try {
        const r = sentencias.map((s) => {
          const st = base.prepare(s.sql);
          const filas = st.all(...(s.params as SQLInputValue[]));
          return { filas, cambios: 0 };
        });
        base.exec("COMMIT");
        return r;
      } catch (e) {
        base.exec("ROLLBACK");
        throw e;
      }
    },
  };
  base.function("usuario_sesion", { deterministic: false }, () => estado.sesion?.usuario_id ?? null);
  base.function("rol_sesion", { deterministic: false }, () => estado.sesion?.rol ?? null);
  for (const archivo of readdirSync(carpeta)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    base.exec(readFileSync(join(carpeta, archivo), "utf8"));
  }
  return estado;
}
