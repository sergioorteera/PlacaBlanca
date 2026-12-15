/**
 * Prueba las migraciones con el SQLite de Node para verificar las reglas que la base
 * hace cumplir, y que el SQL que arma Kysely corre contra el esquema real.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { compilar, db } from "@/data/base/sql";
import { filaTarifa, sentenciasNuevaTarifa } from "@/data/repositorios/tarifas";
import type { TarifaForm } from "@/core/configuracion/esquemas";

const carpeta = join(__dirname, "..", "migrations");

function baseNueva() {
  const base = new DatabaseSync(":memory:");
  base.exec("PRAGMA foreign_keys = ON");
  for (const archivo of readdirSync(carpeta)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    base.exec(readFileSync(join(carpeta, archivo), "utf8"));
  }
  return base;
}

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";
const T = "2026-12-15T08:00:00-05:00";

let base: DatabaseSync;
beforeEach(() => {
  base = baseNueva();
  base.exec(`
    INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en)
      VALUES ('u1', 'Cajero', 'cajero', 'x', 'cajero', '${T}');
    INSERT INTO turnos (id, usuario_id, abierto_en) VALUES ('t1', 'u1', '${T}');
  `);
});

function estadia(id: string, placa: string, estado = "abierta") {
  base
    .prepare(
      `INSERT INTO estadias (id, consecutivo, placa, tipo_vehiculo_id, entrada_en, estado, salida_en, valor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      `T-${id}`,
      placa,
      CARRO,
      T,
      estado,
      estado === "cerrada" ? T : null,
      estado === "cerrada" ? 0 : null,
    );
}

describe("esquema", () => {
  it("tiene 19 tablas y 4 vistas", () => {
    const tablas = base
      .prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .get() as { n: number };
    const vistas = base.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type = 'view'").get() as {
      n: number;
    };
    expect(tablas.n).toBe(19);
    expect(vistas.n).toBe(4);
  });

  it("permite solo una estadía abierta por placa", () => {
    estadia("e1", "ABC123");
    expect(() => estadia("e2", "ABC123")).toThrow(/UNIQUE/);
    // Cerrada no cuenta.
    base.exec(
      "UPDATE estadias SET estado = 'cerrada', salida_en = '2026-12-15T09:00:00-05:00', valor = 3000 WHERE id = 'e1'",
    );
    expect(() => estadia("e3", "ABC123")).not.toThrow();
  });

  it("no deja cerrar una estadía sin salida ni valor", () => {
    estadia("e1", "ABC123");
    expect(() => base.exec("UPDATE estadias SET estado = 'cerrada' WHERE id = 'e1'")).toThrow(/CHECK/);
  });

  it("permite solo un turno abierto por cajero", () => {
    expect(() =>
      base.exec(`INSERT INTO turnos (id, usuario_id, abierto_en) VALUES ('t2', 'u1', '${T}')`),
    ).toThrow(/UNIQUE/);
  });

  it("un pago apunta a una estadía o a una mensualidad, nunca a las dos ni a ninguna", () => {
    estadia("e1", "ABC123");
    const pago = base.prepare(
      `INSERT INTO pagos (id, consecutivo_recibo, fecha, concepto, valor, turno_id, usuario_id, medio_pago_id, estadia_id, suscripcion_id)
       VALUES (?, ?, ?, ?, ?, 't1', 'u1', ?, ?, ?)`,
    );
    expect(() => pago.run("p0", "R0", T, "estadia", 1000, EFECTIVO, null, null)).toThrow(/CHECK/);
    expect(() => pago.run("p1", "R1", T, "estadia", 1000, EFECTIVO, "e1", null)).not.toThrow();
    expect(() => pago.run("p2", "R2", T, "mensualidad", 1000, EFECTIVO, "e1", null)).toThrow(/CHECK/);
  });

  it("rechaza valores negativos", () => {
    estadia("e1", "ABC123");
    expect(() =>
      base.exec(
        `INSERT INTO pagos (id, consecutivo_recibo, fecha, concepto, valor, turno_id, usuario_id, medio_pago_id, estadia_id)
         VALUES ('p1', 'R1', '${T}', 'estadia', -1, 't1', 'u1', '${EFECTIVO}', 'e1')`,
      ),
    ).toThrow(/CHECK/);
  });

  it("hace cumplir las llaves foráneas", () => {
    expect(() =>
      base.exec(`INSERT INTO turnos (id, usuario_id, abierto_en) VALUES ('t9', 'no-existe', '${T}')`),
    ).toThrow(/FOREIGN KEY/);
  });

  it("calcula ocupación y resultado mensual en las vistas", () => {
    base.exec("UPDATE tipos_vehiculo SET cupos = 10 WHERE nombre = 'Carro'");
    estadia("e1", "ABC123");
    estadia("e2", "DEF456", "cerrada");
    const carro = base.prepare("SELECT * FROM v_ocupacion WHERE nombre = 'Carro'").get() as {
      ocupados: number;
      disponibles: number;
    };
    expect(carro.ocupados).toBe(1);
    expect(carro.disponibles).toBe(9);

    base.exec(`
      INSERT INTO pagos (id, consecutivo_recibo, fecha, concepto, valor, turno_id, usuario_id, medio_pago_id, estadia_id)
        VALUES ('p1', 'R1', '${T}', 'estadia', 5000, 't1', 'u1', '${EFECTIVO}', 'e2');
      INSERT INTO gastos (id, fecha, descripcion, valor, categoria_id, medio_pago_id, usuario_id)
        VALUES ('g1', '${T}', 'Bombillos', 1500, '01a276ff-b80b-751f-9c8d-19b97772e651', '${EFECTIVO}', 'u1');
    `);
    const mes = base.prepare("SELECT * FROM v_resultado_mensual WHERE mes = '2026-12'").get();
    expect(mes).toMatchObject({ ingresos: 5000, gastos: 1500, utilidad: 3500 });
  });
});

describe("consultas de Kysely contra el esquema real", () => {
  const correr = (c: Parameters<typeof compilar>[0]) => {
    const { sql, params } = compilar(c);
    return base.prepare(sql).all(...(params as (string | number | null)[]));
  };

  it("lee el parqueadero y la ocupación", () => {
    expect(correr(db.selectFrom("parqueadero").selectAll())).toHaveLength(1);
    expect(correr(db.selectFrom("v_ocupacion").selectAll().orderBy("nombre"))).toHaveLength(3);
  });

  it("guarda la impresora y la auditoría", () => {
    correr(
      db
        .updateTable("parqueadero")
        .set({ impresora_conexion: "red", impresora_destino: "192.168.1.50:9100", ancho_papel: 58 }),
    );
    correr(
      db.insertInto("auditoria").values({
        id: "a1",
        fecha: T,
        accion: "configurar_impresora",
        entidad: "parqueadero",
        entidad_id: null,
        datos: JSON.stringify({ conexion: "red" }),
        usuario_id: null,
      }),
    );
    expect(correr(db.selectFrom("parqueadero").select(["impresora_conexion", "ancho_papel"]))).toEqual([
      { impresora_conexion: "red", ancho_papel: 58 },
    ]);
  });
});

describe("tarifas con vigencia", () => {
  const correr = (c: Parameters<typeof compilar>[0]) => {
    const { sql, params } = compilar(c);
    return base.prepare(sql).all(...(params as (string | number | null)[]));
  };
  const tarifa = (desde: string, valor: number): TarifaForm => ({
    tipo_vehiculo_id: CARRO,
    modalidad: "hora_fraccion",
    valor_minuto: 0,
    valor_hora: valor,
    minutos_fraccion: 15,
    valor_fraccion: 800,
    horas_plena: 24,
    valor_plena: 0,
    minutos_gracia: 0,
    cobro_minimo: 0,
    tope_dia: null,
    nocturna: false,
    valor_nocturno: null,
    hora_inicio_nocturno: null,
    hora_fin_nocturno: null,
    redondeo: 50,
    vigente_desde: desde,
  });

  it("publicar una tarifa cierra la anterior y deja una sola vigente", () => {
    for (const s of sentenciasNuevaTarifa(tarifa("2026-12-01T00:00:00-05:00", 3000), "t1")) correr(s);
    for (const s of sentenciasNuevaTarifa(tarifa("2026-12-15T00:00:00-05:00", 3500), "t2")) correr(s);
    const filas = base.prepare("SELECT id, vigente_hasta FROM tarifas ORDER BY vigente_desde").all();
    expect(filas).toEqual([
      { id: "t1", vigente_hasta: "2026-12-15T00:00:00-05:00" },
      { id: "t2", vigente_hasta: null },
    ]);
  });

  it("la base impide dos tarifas vigentes para el mismo tipo", () => {
    correr(db.insertInto("tarifas").values(sentenciaFila("a")));
    expect(() => correr(db.insertInto("tarifas").values(sentenciaFila("b")))).toThrow(/UNIQUE/);
  });

  it("la franja nocturna va completa o no va", () => {
    expect(() =>
      correr(db.insertInto("tarifas").values({ ...sentenciaFila("n"), valor_nocturno: 5000 })),
    ).toThrow(/franja nocturna/);
  });

  function sentenciaFila(id: string) {
    return filaTarifa(tarifa(T, 3000), id);
  }
});
