/**
 * Flujo completo de turno, entrada, salida y cierre con los repositorios reales: el puente
 * nativo se reemplaza por SQLite de Node con las mismas migraciones y disparadores.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sesion } from "@/core/permisos";
import { type BasePrueba, baseDePrueba } from "./apoyo/base";

let bp: BasePrueba;

vi.mock("@/data/plataforma/nativo", () => ({
  enEscritorio: () => true,
  nativo: {
    consultar: async (sql: string, params: unknown[]) => bp.consultar(sql, params),
    transaccion: async (s: { sql: string; params: unknown[] }[]) => bp.transaccion(s),
  },
}));

const { abrirTurno, cerrarTurno, obtenerTurnoAbierto, resumenTurno } =
  await import("@/data/repositorios/turnos");
const { buscarParaSalida, liquidar, listarVehiculosDentro, registrarEntrada, registrarSalida, tipoConocido } =
  await import("@/data/repositorios/estadias");
const { publicarTarifa } = await import("@/data/repositorios/tarifas");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";
const NEQUI = "01a276ff-b805-7722-8d52-0ba339d3fe74";

const admin: Sesion = { usuario_id: "admin", nombre: "Ana", usuario: "ana", rol: "admin" };
const cajero: Sesion = { usuario_id: "cajero", nombre: "Carlos", usuario: "carlos", rol: "cajero" };

function como(s: Sesion) {
  bp.sesion = s;
  return s;
}

beforeEach(async () => {
  bp = baseDePrueba();
  bp.base.exec(`
    INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
      ('admin', 'Ana', 'ana', 'x', 'admin', 'x'),
      ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x');
  `);
  await publicarTarifa(como(admin), {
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
});

describe("operación de un turno", () => {
  it("sin turno abierto no se registran entradas", async () => {
    como(cajero);
    await expect(
      registrarEntrada(cajero, "no-existe", { placa: "ABC123", tipo_vehiculo_id: CARRO }),
    ).rejects.toThrow(/Abra un turno/);
  });

  it("entrada, salida con cobro y cierre del turno", async () => {
    como(cajero);
    await abrirTurno(cajero, 50_000);
    const turno = (await obtenerTurnoAbierto("cajero"))!;
    expect(turno.base_inicial).toBe(50_000);

    const e1 = await registrarEntrada(cajero, turno.id, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    const e2 = await registrarEntrada(cajero, turno.id, { placa: "XYZ98D", tipo_vehiculo_id: CARRO });
    expect(e1.consecutivo).toBe("T000001");
    expect(e2.consecutivo).toBe("T000002");
    expect(e1.tarifa_id).not.toBeNull();
    await expect(
      registrarEntrada(cajero, turno.id, { placa: "ABC123", tipo_vehiculo_id: CARRO }),
    ).rejects.toThrow(/ABC123 ya está dentro/);
    expect(await listarVehiculosDentro()).toHaveLength(2);
    expect(await tipoConocido("ABC123")).toBe(CARRO);

    // Se busca por tiquete o por placa.
    expect((await buscarParaSalida("T000001")).id).toBe(e1.id);
    const x = await buscarParaSalida("XYZ98D");

    // 1 h 20 min: primera hora + 2 fracciones.
    const salida = (desde: string, minutos: number) =>
      new Date(Date.parse(desde) + minutos * 60_000).toISOString().replace("Z", "+00:00");
    const l1 = await liquidar(e1, salida(e1.entrada_en, 80));
    expect(l1.detalle.total).toBe(3000 + 2 * 700);
    const r1 = await registrarSalida(cajero, turno.id, e1, l1, { medio_pago_id: EFECTIVO, recibido: 5000 });
    expect(r1).toMatchObject({
      estado: "cerrada",
      valor: 4400,
      consecutivo_recibo: "R000001",
      recibido: 5000,
    });
    expect(JSON.parse(r1.detalle_cobro!).total).toBe(4400);

    // Dentro de la gracia no hay pago ni recibo.
    const l2 = await liquidar(x, salida(x.entrada_en, 3));
    expect(l2.detalle.regla).toBe("gracia");
    const r2 = await registrarSalida(cajero, turno.id, x, l2, { medio_pago_id: NEQUI, recibido: null });
    expect(r2.consecutivo_recibo).toBeNull();

    await expect(buscarParaSalida("T000001")).rejects.toThrow(/ya tiene salida/);
    await expect(
      registrarSalida(cajero, turno.id, e1, l1, { medio_pago_id: EFECTIVO, recibido: null }),
    ).rejects.toThrow(/ya tiene salida/);

    const resumen = await resumenTurno(turno.id);
    expect(resumen).toMatchObject({ entradas: 2, salidas: 2, total: 4400, efectivoEsperado: 54_400 });
    expect(resumen.porMedio.find((m) => m.id === EFECTIVO)).toMatchObject({ total: 4400, cantidad: 1 });

    const cerrado = await cerrarTurno(cajero, turno.id, 54_000);
    expect(cerrado).toMatchObject({
      estado: "cerrado",
      efectivo_esperado: 54_400,
      efectivo_contado: 54_000,
      diferencia: -400,
      consecutivo_cierre: "C000001",
      cajero: "Carlos",
    });
    expect(await obtenerTurnoAbierto("cajero")).toBeNull();
  });

  it("no se puede operar en el turno de otro usuario", async () => {
    como(admin);
    await abrirTurno(admin, 0);
    const turnoAdmin = (await obtenerTurnoAbierto("admin"))!;
    como(cajero);
    await expect(
      registrarEntrada(cajero, turnoAdmin.id, { placa: "ABC123", tipo_vehiculo_id: CARRO }),
    ).rejects.toThrow(/Abra un turno/);
    await expect(cerrarTurno(cajero, turnoAdmin.id, 0)).rejects.toThrow(/Solo quien abrió/);
  });

  it("el efectivo recibido debe alcanzar", async () => {
    como(cajero);
    await abrirTurno(cajero, 0);
    const turno = (await obtenerTurnoAbierto("cajero"))!;
    const e = await registrarEntrada(cajero, turno.id, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    const l = await liquidar(e, new Date(Date.parse(e.entrada_en) + 30 * 60_000).toISOString());
    await expect(
      registrarSalida(cajero, turno.id, e, l, { medio_pago_id: EFECTIVO, recibido: 1000 }),
    ).rejects.toThrow(/no alcanza/);
  });
});
