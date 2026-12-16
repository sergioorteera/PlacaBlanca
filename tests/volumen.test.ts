/**
 * Volumen: la operación no debe volverse lenta a medida que crece el historial. Se revisa el
 * plan de las consultas que corren en cada entrada y salida (ninguna puede recorrer una tabla
 * que crece) y se mide la lista de vehículos dentro con un historial grande.
 */
import { describe, expect, it, vi } from "vitest";
import type { Sesion } from "@/core/permisos";
import { type BasePrueba, baseDePrueba } from "./apoyo/base";

let bp: BasePrueba;
const usadas: { sql: string; params: unknown[] }[] = [];

vi.mock("@/data/plataforma/nativo", () => ({
  enEscritorio: () => true,
  nativo: {
    consultar: async (sql: string, params: unknown[]) => {
      usadas.push({ sql, params });
      return bp.consultar(sql, params);
    },
    transaccion: async (s: { sql: string; params: unknown[] }[]) => {
      usadas.push(...s);
      return bp.transaccion(s);
    },
  },
}));

const { abrirTurno, obtenerTurnoAbierto, resumenTurno } = await import("@/data/repositorios/turnos");
const { publicarTarifa } = await import("@/data/repositorios/tarifas");
const { aIsoConZona } = await import("@/core/fechas");
const { buscarParaSalida, liquidar, listarVehiculosDentro, registrarEntrada, registrarSalida, tipoConocido } =
  await import("@/data/repositorios/estadias");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";
const admin: Sesion = { usuario_id: "admin", nombre: "Ana", usuario: "ana", rol: "admin" };
const cajero: Sesion = { usuario_id: "cajero", nombre: "Carlos", usuario: "carlos", rol: "cajero" };

/** Tablas que crecen con el uso: recorrerlas completas en la operación diaria es un error. */
const CRECEN = ["estadias", "pagos", "auditoria", "suscripciones", "gastos", "movimientos_caja", "turnos"];

function recorridos(sql: string, params: unknown[]): string[] {
  const plan = bp.base.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as never[]));
  const alias = new Map<string, string>();
  for (const m of sql.matchAll(/"?(\w+)"?\s+as\s+"?(\w+)"?/gi)) alias.set(m[2], m[1]);
  return plan
    .map((f) => String(f.detail))
    .filter((d) => {
      const m = /^SCAN (\w+)/.exec(d);
      return !!m && !d.includes("USING") && CRECEN.includes(alias.get(m[1]) ?? m[1]);
    });
}

describe("volumen", () => {
  it("entrada, salida y resumen del turno no recorren tablas completas", async () => {
    bp = baseDePrueba();
    bp.base.exec(`INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en)
                  VALUES ('admin', 'Ana', 'ana', 'x', 'admin', 'x'), ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x')`);
    bp.sesion = admin;
    await publicarTarifa(admin, {
      tipo_vehiculo_id: CARRO,
      modalidad: "hora_fraccion",
      valor_minuto: 0,
      valor_hora: 3000,
      minutos_fraccion: 15,
      valor_fraccion: 700,
      horas_plena: 24,
      valor_plena: 0,
      minutos_gracia: 5,
      cobro_minimo: 0,
      tope_dia: null,
      nocturna: false,
      valor_nocturno: null,
      hora_inicio_nocturno: null,
      hora_fin_nocturno: null,
      redondeo: 50,
      vigente_desde: "2026-01-01T00:00:00-05:00",
    });
    bp.sesion = cajero;
    await abrirTurno(cajero, 0);
    const turno = (await obtenerTurnoAbierto("cajero"))!;

    usadas.length = 0;
    await tipoConocido("ABC123");
    const e = await registrarEntrada(cajero, turno.id, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    await listarVehiculosDentro();
    const encontrada = await buscarParaSalida(e.consecutivo);
    const l = await liquidar(encontrada, aIsoConZona(new Date(Date.now() + 3_600_000)));
    await registrarSalida(cajero, turno.id, encontrada, l, { medio_pago_id: EFECTIVO, recibido: null });
    await resumenTurno(turno.id);
    expect(l.detalle.total).toBeGreaterThan(0); // con cobro: también pasa por el pago y su disparador

    // El disparador de pagos también se revisa: corre en cada cobro.
    usadas.push({
      sql: `SELECT 1 FROM pagos WHERE estadia_id = ? AND estado = 'valido'`,
      params: [e.id],
    });
    const malos = usadas.flatMap(({ sql, params }) =>
      recorridos(sql, params).map((r) => `${r}  <=  ${sql.slice(0, 90)}`),
    );
    expect(malos).toEqual([]);
  });

  it("con un historial grande la lista de vehículos dentro sigue siendo rápida", async () => {
    bp = baseDePrueba();
    const b = bp.base;
    b.exec(`INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en)
              VALUES ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x');
            INSERT INTO turnos (id, usuario_id, abierto_en, base_inicial, estado)
              VALUES ('t1', 'cajero', '2025-01-01T06:00:00-05:00', 0, 'abierto');`);
    bp.sesion = cajero;
    const entrada = b.prepare(`INSERT INTO estadias (id, consecutivo, placa, tipo_vehiculo_id, entrada_en,
      estado, turno_entrada_id, usuario_entrada_id) VALUES (?, ?, ?, ?, ?, 'abierta', 't1', 'cajero')`);
    const salida =
      b.prepare(`UPDATE estadias SET estado = 'cerrada', salida_en = ?, minutos = 60, valor = 3000,
      turno_salida_id = 't1', usuario_salida_id = 'cajero' WHERE id = ?`);
    const pago =
      b.prepare(`INSERT INTO pagos (id, consecutivo_recibo, fecha, concepto, valor, estado, turno_id,
      usuario_id, medio_pago_id, estadia_id) VALUES (?, ?, ?, 'estadia', 3000, 'valido', 't1', 'cajero', ?, ?)`);
    // Unos 6 meses de un parqueadero con 300 salidas al día, y 200 vehículos dentro.
    const cerradas = 50_000;
    const dentro = 200;
    b.exec("BEGIN");
    for (let i = 0; i < cerradas + dentro; i++) {
      const fecha = new Date(Date.UTC(2025, 0, 1) + i * 300_000).toISOString().slice(0, 19) + "-05:00";
      const n = String(i + 1).padStart(6, "0");
      entrada.run(`e${i}`, `T${n}`, `P${n}`, CARRO, fecha);
      if (i < cerradas) {
        salida.run(fecha, `e${i}`);
        pago.run(`p${i}`, `R${n}`, fecha, EFECTIVO, `e${i}`);
      }
    }
    b.exec("COMMIT");

    expect(await listarVehiculosDentro()).toHaveLength(dentro);
    const inicio = performance.now();
    for (let i = 0; i < 3; i++) await listarVehiculosDentro();
    const promedio = (performance.now() - inicio) / 3;
    // Sin el índice de pagos por estadía tardaba más de 600 ms con estos datos; con él, unos 2 ms.
    expect(promedio).toBeLessThan(150);
  });
});
