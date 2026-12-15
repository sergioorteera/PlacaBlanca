/**
 * Kysely solo arma el SQL tipado; quien lo ejecuta es Rust (comandos `consultar` y `transaccion`).
 * Así las mismas consultas sirven el día que se pase a PostgreSQL.
 */
import {
  type Compilable,
  DummyDriver,
  Kysely,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from "kysely";
import type { BaseDatos } from "@/data/base/esquema";
import { nativo, type SentenciaSql } from "@/data/plataforma/nativo";

export const db = new Kysely<BaseDatos>({
  dialect: {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (k) => new SqliteIntrospector(k),
    createQueryCompiler: () => new SqliteQueryCompiler(),
  },
});

type FilaDe<C> = C extends Compilable<infer R> ? R : never;

export function compilar(consulta: Compilable<unknown>): SentenciaSql {
  const { sql, parameters } = consulta.compile();
  return { sql, params: parameters };
}

/** Ejecuta una consulta de lectura y devuelve sus filas tipadas. */
export async function consultar<C extends Compilable<unknown>>(consulta: C): Promise<FilaDe<C>[]> {
  const { sql, params } = compilar(consulta);
  return (await nativo.consultar(sql, params)) as FilaDe<C>[];
}

/** Ejecuta varias escrituras en una sola transacción: quedan todas o ninguna. */
export async function enTransaccion(consultas: Compilable<unknown>[]) {
  return nativo.transaccion(consultas.map(compilar));
}

/** Como `enTransaccion`, pero autorizada con el usuario y la clave de un administrador. */
export async function enTransaccionAutorizada(
  consultas: Compilable<unknown>[],
  usuario: string,
  clave: string,
) {
  return nativo.transaccionAutorizada(consultas.map(compilar), usuario, clave);
}
