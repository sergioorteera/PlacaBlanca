/**
 * Datos de los reportes de contabilidad. Las cifras salen de las vistas `v_ingresos`
 * (pagos válidos) y `v_egresos` (gastos válidos), las mismas para pantalla y Excel.
 */
import { sql } from "kysely";
import { type Rango, limites, validarRango } from "@/core/contabilidad/periodos";
import {
  type GrupoGasto,
  type GrupoIngreso,
  type GrupoSalidas,
  type Reporte,
  armarReporte,
} from "@/core/contabilidad/reporte";
import { type Sesion, exigir } from "@/core/permisos";
import { db, consultar } from "@/data/base/sql";

function revisar(sesion: Sesion | null, r: Rango) {
  exigir(sesion, "ver_contabilidad");
  const error = validarRango(r);
  if (error) throw new Error(error);
  return limites(r);
}

const dia = (columna: string) => sql<string>`substr(${sql.ref(columna)}, 1, 10)`;

export async function obtenerReporte(sesion: Sesion | null, r: Rango): Promise<Reporte> {
  const l = revisar(sesion, r);
  const [ingresos, gastos, salidas] = await Promise.all([
    consultar(
      db
        .selectFrom("v_ingresos as i")
        .innerJoin("usuarios as u", "u.id", "i.usuario_id")
        .leftJoin("estadias as e", "e.id", "i.estadia_id")
        .leftJoin("suscripciones as s", "s.id", "i.suscripcion_id")
        .leftJoin("vehiculos as v", "v.id", "s.vehiculo_id")
        .leftJoin("tipos_vehiculo as t", (j) =>
          j.on((eb) =>
            eb.or([
              eb("t.id", "=", eb.ref("e.tipo_vehiculo_id")),
              eb("t.id", "=", eb.ref("v.tipo_vehiculo_id")),
            ]),
          ),
        )
        .select([
          dia("i.fecha").as("dia"),
          "i.concepto",
          "i.medio_pago",
          sql<string>`coalesce(t.nombre, 'Sin tipo')`.as("tipo_vehiculo"),
          "u.nombre as usuario",
          sql<number>`count(*)`.as("cantidad"),
          sql<number>`sum(i.valor)`.as("total"),
        ])
        .where("i.fecha", ">=", l.desde)
        .where("i.fecha", "<", l.hastaExclusivo)
        .groupBy(["dia", "i.concepto", "i.medio_pago", "tipo_vehiculo", "u.nombre"]),
    ),
    consultar(
      db
        .selectFrom("v_egresos as g")
        .select([
          dia("g.fecha").as("dia"),
          "g.categoria",
          sql<number>`count(*)`.as("cantidad"),
          sql<number>`sum(g.valor)`.as("total"),
        ])
        .where("g.fecha", ">=", l.desde)
        .where("g.fecha", "<", l.hastaExclusivo)
        .groupBy(["dia", "g.categoria"]),
    ),
    consultar(
      db
        .selectFrom("estadias as e")
        .innerJoin("tipos_vehiculo as t", "t.id", "e.tipo_vehiculo_id")
        .select([
          dia("e.salida_en").as("dia"),
          "t.nombre as tipo_vehiculo",
          sql<number>`count(*)`.as("salidas"),
          sql<number>`coalesce(sum(e.minutos), 0)`.as("minutos"),
        ])
        .where("e.estado", "=", "cerrada")
        .where("e.salida_en", ">=", l.desde)
        .where("e.salida_en", "<", l.hastaExclusivo)
        .groupBy(["dia", "t.nombre"]),
    ),
  ]);
  return armarReporte(r, ingresos as GrupoIngreso[], gastos as GrupoGasto[], salidas as GrupoSalidas[]);
}

/** Cada pago válido del periodo, para el Excel. */
export function detalleIngresos(sesion: Sesion | null, r: Rango) {
  const l = revisar(sesion, r);
  return consultar(
    db
      .selectFrom("pagos as p")
      .innerJoin("medios_pago as m", "m.id", "p.medio_pago_id")
      .innerJoin("usuarios as u", "u.id", "p.usuario_id")
      .leftJoin("estadias as e", "e.id", "p.estadia_id")
      .leftJoin("suscripciones as s", "s.id", "p.suscripcion_id")
      .leftJoin("vehiculos as v", "v.id", "s.vehiculo_id")
      .leftJoin("tipos_vehiculo as t", (j) =>
        j.on((eb) =>
          eb.or([
            eb("t.id", "=", eb.ref("e.tipo_vehiculo_id")),
            eb("t.id", "=", eb.ref("v.tipo_vehiculo_id")),
          ]),
        ),
      )
      .select([
        "p.fecha",
        "p.consecutivo_recibo",
        "p.concepto",
        sql<string>`coalesce(e.placa, v.placa, '')`.as("placa"),
        sql<string>`coalesce(t.nombre, '')`.as("tipo_vehiculo"),
        "e.consecutivo as tiquete",
        "e.entrada_en",
        "e.salida_en",
        "e.minutos",
        "m.nombre as medio_pago",
        "u.nombre as usuario",
        "p.valor",
      ])
      .where("p.estado", "=", "valido")
      .where("p.fecha", ">=", l.desde)
      .where("p.fecha", "<", l.hastaExclusivo)
      .orderBy("p.fecha"),
  );
}
export type DetalleIngreso = Awaited<ReturnType<typeof detalleIngresos>>[number];

/** Turnos cerrados en el periodo, para el Excel. */
export function cierresDelPeriodo(sesion: Sesion | null, r: Rango) {
  const l = revisar(sesion, r);
  return consultar(
    db
      .selectFrom("turnos as t")
      .innerJoin("usuarios as u", "u.id", "t.usuario_id")
      .select([
        "t.consecutivo_cierre",
        "u.nombre as cajero",
        "t.abierto_en",
        "t.cerrado_en",
        "t.base_inicial",
        "t.efectivo_esperado",
        "t.efectivo_contado",
        "t.diferencia",
      ])
      .where("t.estado", "=", "cerrado")
      .where("t.cerrado_en", ">=", l.desde)
      .where("t.cerrado_en", "<", l.hastaExclusivo)
      .orderBy("t.cerrado_en"),
  );
}
export type CierrePeriodo = Awaited<ReturnType<typeof cierresDelPeriodo>>[number];
