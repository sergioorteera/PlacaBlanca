/** Caja completa: movimientos, cierre con arqueo, cierre de un turno ajeno y anulaciones. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { totalConteo, validarConteo } from "@/core/caja/arqueo";
import type { Sesion } from "@/core/permisos";
import { type BasePrueba, baseDePrueba } from "./apoyo/base";

let bp: BasePrueba;

const admin: Sesion = { usuario_id: "admin", nombre: "Ana", usuario: "ana", rol: "admin" };
const cajero: Sesion = { usuario_id: "cajero", nombre: "Carlos", usuario: "carlos", rol: "cajero" };

vi.mock("@/data/plataforma/nativo", () => ({
  enEscritorio: () => true,
  nativo: {
    consultar: async (sql: string, params: unknown[]) => bp.consultar(sql, params),
    transaccion: async (s: { sql: string; params: unknown[] }[]) => bp.transaccion(s),
    // Imita a Rust: solo un administrador con su clave autoriza, y la transacción corre a su nombre.
    transaccionAutorizada: async (
      s: { sql: string; params: unknown[] }[],
      usuario: string,
      clave: string,
    ) => {
      const autorizado = usuario === "ana" && clave === "clave" ? admin : null;
      if (!autorizado) throw new Error("Usuario o clave incorrectos");
      const antes = bp.sesion;
      bp.sesion = autorizado;
      try {
        return bp.transaccion(s);
      } finally {
        bp.sesion = antes;
      }
    },
  },
}));

const { abrirTurno, cerrarTurno, obtenerTurnoAbierto, resumenTurno } =
  await import("@/data/repositorios/turnos");
const { registrarEntrada, registrarSalida, liquidar } = await import("@/data/repositorios/estadias");
const { anular, buscarAnulable, listarAnulaciones, listarMovimientos, listarTurnos, registrarMovimiento } =
  await import("@/data/repositorios/caja");
const { guardarPlan, listarPlanes, venderMensualidad } = await import("@/data/repositorios/mensualidades");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";
const NEQUI = "01a276ff-b805-7722-8d52-0ba339d3fe74";

let turnoId: string;

beforeEach(async () => {
  bp = baseDePrueba();
  bp.base.exec(`
    INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
      ('admin', 'Ana', 'ana', 'x', 'admin', 'x'),
      ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x');
    INSERT INTO tarifas (id, tipo_vehiculo_id, modalidad, valor_hora, valor_fraccion, redondeo, vigente_desde)
      VALUES ('t1', '${CARRO}', 'hora_fraccion', 3000, 700, 50, '2026-01-01T00:00:00-05:00');
  `);
  bp.sesion = cajero;
  await abrirTurno(cajero, 50_000);
  turnoId = (await obtenerTurnoAbierto("cajero"))!.id;
});

async function cobrar(placa: string, minutos: number, medio_pago_id = EFECTIVO) {
  const e = await registrarEntrada(cajero, turnoId, { placa, tipo_vehiculo_id: CARRO });
  const l = await liquidar(e, new Date(Date.parse(e.entrada_en) + minutos * 60_000).toISOString());
  return registrarSalida(cajero, turnoId, e, l, { medio_pago_id, recibido: null });
}

describe("arqueo", () => {
  it("suma el conteo y rechaza cantidades inválidas", () => {
    expect(totalConteo({ "50000": 1, "20000": 2, "500": 3 })).toBe(91_500);
    expect(validarConteo({ "3000": 1 })).toMatch(/desconocida/);
    expect(validarConteo({ "1000": 1.5 })).toMatch(/enteros/);
  });
});

describe("caja", () => {
  it("los retiros e ingresos cambian el efectivo esperado", async () => {
    await cobrar("ABC123", 60);
    await registrarMovimiento(cajero, turnoId, { tipo: "retiro", valor: 20_000, motivo: "Consignación" });
    await registrarMovimiento(cajero, turnoId, { tipo: "ingreso", valor: 5_000, motivo: "Sencillo" });
    await expect(
      registrarMovimiento(cajero, turnoId, { tipo: "retiro", valor: 0, motivo: "x" }),
    ).rejects.toThrow();
    expect(await listarMovimientos(turnoId)).toHaveLength(2);
    expect((await resumenTurno(turnoId)).efectivoEsperado).toBe(50_000 + 3_000 - 20_000 + 5_000);
    expect(() => bp.base.exec("UPDATE movimientos_caja SET valor = 1")).toThrow(/no se modifica/);
  });

  it("lo cobrado por Nequi no entra al cuadre de efectivo y se muestra aparte", async () => {
    await cobrar("ABC123", 60, NEQUI);
    await cobrar("XYZ789", 60, NEQUI);
    await cobrar("JKL456", 60);
    const r = await resumenTurno(turnoId);
    expect(r.efectivoEsperado).toBe(50_000 + 3_000);
    expect(r.otrosMedios).toMatchObject([{ nombre: "Nequi", total: 6_000, cantidad: 2 }]);
    expect(r.totalOtrosMedios).toBe(6_000);
    // El cajero cuenta solo billetes y monedas: la caja cuadra, no sobra lo de Nequi.
    const t = await cerrarTurno(cajero, turnoId, 53_000, { "50000": 1, "2000": 1, "1000": 1 });
    expect(t).toMatchObject({ efectivo_esperado: 53_000, diferencia: 0 });
    const [fila] = await listarTurnos();
    expect(fila).toMatchObject({
      diferencia: 0,
      cobrado_efectivo: 3_000,
      otrosMedios: [{ nombre: "Nequi", total: 6_000 }],
    });
  });

  it("un turno sin otros medios no muestra nada aparte", async () => {
    await cobrar("ABC123", 60);
    expect((await resumenTurno(turnoId)).otrosMedios).toEqual([]);
    expect((await listarTurnos())[0].otrosMedios).toEqual([]);
  });

  it("cierra con arqueo que debe sumar lo contado", async () => {
    await expect(cerrarTurno(cajero, turnoId, 60_000, { "50000": 1 })).rejects.toThrow(/no suma/);
    const t = await cerrarTurno(cajero, turnoId, 60_000, { "50000": 1, "10000": 1 });
    expect(t).toMatchObject({ diferencia: 10_000, cerrado_por: "cajero", cerrado_por_nombre: "Carlos" });
    expect(JSON.parse(t.arqueo!)).toEqual({ "50000": 1, "10000": 1 });
  });

  it("el administrador cierra el turno que un cajero dejó abierto", async () => {
    bp.sesion = admin;
    const t = await cerrarTurno(admin, turnoId, 50_000);
    expect(t).toMatchObject({ estado: "cerrado", cajero: "Carlos", cerrado_por_nombre: "Ana" });
    expect((await listarTurnos())[0].cerrado_por_nombre).toBe("Ana");
  });

  it("anula un cobro con la clave del administrador y sale del recaudo", async () => {
    const e = await cobrar("ABC123", 60);
    const a = await buscarAnulable(e.consecutivo_recibo!);
    expect(a).toMatchObject({ tipo: "estadia", placa: "ABC123", valor: 3000 });
    await expect(anular(cajero, a, "Cobro duplicado", { usuario: "carlos", clave: "x" })).rejects.toThrow(
      /incorrectos/,
    );
    await expect(anular(cajero, a, " ", { usuario: "ana", clave: "clave" })).rejects.toThrow(/motivo/);
    await anular(cajero, a, "Cobro duplicado", { usuario: "ana", clave: "clave" });

    expect((await resumenTurno(turnoId)).total).toBe(0);
    const [r] = await listarAnulaciones();
    expect(r).toMatchObject({ administrador: "Ana", solicitante: "Carlos", motivo: "Cobro duplicado" });
    await expect(buscarAnulable(e.consecutivo)).rejects.toThrow(/ya está anulado/);
    await expect(buscarAnulable(e.consecutivo_recibo!)).rejects.toThrow(/ya está anulado/);
  });

  it("anula una entrada equivocada y la placa puede volver a entrar", async () => {
    const e = await registrarEntrada(cajero, turnoId, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    const a = await buscarAnulable(e.consecutivo);
    expect(a).toMatchObject({ tipo: "estadia", estado: "abierta", pago_id: null });
    await anular(cajero, a, "Placa mal escrita", { usuario: "ana", clave: "clave" });
    await registrarEntrada(cajero, turnoId, { placa: "ABC123", tipo_vehiculo_id: CARRO });
  });

  it("anula una mensualidad y su pago", async () => {
    bp.sesion = admin;
    await guardarPlan(admin, null, {
      nombre: "Mes",
      tipo_vehiculo_id: CARRO,
      dias: 30,
      valor: 100_000,
      activo: true,
    });
    bp.sesion = cajero;
    const [plan] = await listarPlanes();
    const m = await venderMensualidad(
      cajero,
      turnoId,
      {
        placa: "XYZ987",
        cliente_nombre: "Luz",
        cliente_tipo_documento: "CC",
        cliente_documento: "",
        cliente_telefono: "",
        plan_id: plan.id,
        medio_pago_id: EFECTIVO,
        recibido: null,
      },
      plan,
    );
    const a = await buscarAnulable(m.consecutivo_recibo!);
    expect(a).toMatchObject({ tipo: "mensualidad", placa: "XYZ987", valor: 100_000 });
    await anular(cajero, a, "Cliente desistió", { usuario: "ana", clave: "clave" });
    const e = await registrarEntrada(cajero, turnoId, { placa: "XYZ987", tipo_vehiculo_id: CARRO });
    expect(e.suscripcion_id).toBeNull();
  });

  it("no anula recibos de un turno ya cerrado", async () => {
    const e = await cobrar("ABC123", 60);
    const a = await buscarAnulable(e.consecutivo_recibo!);
    await cerrarTurno(cajero, turnoId, 53_000);
    await expect(buscarAnulable(e.consecutivo_recibo!)).rejects.toThrow(/turno ya cerrado/);
    // Aunque la búsqueda fuera anterior al cierre, la base lo rechaza.
    await expect(anular(cajero, a, "Tarde", { usuario: "ana", clave: "clave" })).rejects.toThrow(
      /turno ya cerrado/,
    );
  });

  it("no deja anulada una estadía con su pago todavía válido", async () => {
    const e = await registrarEntrada(cajero, turnoId, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    const a = await buscarAnulable(e.consecutivo);
    // El vehículo sale y paga mientras el administrador escribe su clave.
    const l = await liquidar(e, new Date(Date.parse(e.entrada_en) + 60 * 60_000).toISOString());
    await registrarSalida(cajero, turnoId, e, l, { medio_pago_id: EFECTIVO, recibido: null });
    await expect(anular(cajero, a, "Error", { usuario: "ana", clave: "clave" })).rejects.toThrow(
      /pago válido/,
    );
  });

  it("la base no acepta anulaciones sin anular la entidad ni a nombre de otro", () => {
    bp.sesion = admin;
    expect(() =>
      bp.base.exec(`INSERT INTO anulaciones (id, entidad, entidad_id, motivo, fecha, usuario_admin_id)
        VALUES ('a', 'pago', 'no', 'x', 'x', 'admin')`),
    ).toThrow(/misma operación/);
    bp.sesion = cajero;
    expect(() =>
      bp.base.exec(`INSERT INTO anulaciones (id, entidad, entidad_id, motivo, fecha, usuario_admin_id)
        VALUES ('a', 'pago', 'no', 'x', 'x', 'admin')`),
    ).toThrow(/Solo el administrador/);
  });
});
