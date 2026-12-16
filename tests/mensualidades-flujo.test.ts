/** Venta y renovación de mensualidades contra SQLite real, y su efecto en el cobro de la salida. */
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

const { abrirTurno, obtenerTurnoAbierto, resumenTurno } = await import("@/data/repositorios/turnos");
const { guardarPlan, listarPlanes, listarMensualidades, venderMensualidad, datosPorPlaca } =
  await import("@/data/repositorios/mensualidades");
const { registrarEntrada, liquidar } = await import("@/data/repositorios/estadias");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const MOTO = "01a276ff-b802-7a75-94ce-5cda2c7214e3";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";

const admin: Sesion = { usuario_id: "admin", nombre: "Ana", usuario: "ana", rol: "admin" };
const cajero: Sesion = { usuario_id: "cajero", nombre: "Carlos", usuario: "carlos", rol: "cajero" };

const venta = {
  placa: "ABC123",
  cliente_nombre: "María Pérez",
  cliente_tipo_documento: "CC" as const,
  cliente_documento: "1061000000",
  cliente_telefono: "3001112233",
  plan_id: "",
  medio_pago_id: EFECTIVO,
  recibido: null,
};

let turnoId: string;

beforeEach(async () => {
  bp = baseDePrueba();
  bp.base.exec(`
    INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
      ('admin', 'Ana', 'ana', 'x', 'admin', 'x'),
      ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x');
  `);
  bp.sesion = admin;
  await guardarPlan(admin, null, {
    nombre: "Mes carro",
    tipo_vehiculo_id: CARRO,
    dias: 30,
    valor: 120_000,
    activo: true,
  });
  await guardarPlan(admin, null, {
    nombre: "Mes moto",
    tipo_vehiculo_id: MOTO,
    dias: 30,
    valor: 50_000,
    activo: true,
  });
  bp.sesion = cajero;
  await abrirTurno(cajero, 0);
  turnoId = (await obtenerTurnoAbierto("cajero"))!.id;
});

const plan = async (nombre: string) => (await listarPlanes()).find((p) => p.nombre === nombre)!;

describe("mensualidades", () => {
  it("el cajero no crea planes", async () => {
    await expect(
      guardarPlan(cajero, null, { nombre: "x", tipo_vehiculo_id: CARRO, dias: 1, valor: 1, activo: true }),
    ).rejects.toThrow(/permiso/);
  });

  it("vende, renueva encadenando fechas y el pago entra al turno", async () => {
    const p = await plan("Mes carro");
    const m1 = await venderMensualidad(cajero, turnoId, { ...venta, plan_id: p.id }, p);
    expect(m1).toMatchObject({
      placa: "ABC123",
      cliente: "María Pérez",
      valor: 120_000,
      consecutivo_recibo: "R000001",
    });
    expect(m1.fin.slice(0, 10) > m1.inicio.slice(0, 10)).toBe(true);

    // Renovar: empieza cuando termina la anterior, y actualiza el teléfono del cliente.
    const m2 = await venderMensualidad(
      cajero,
      turnoId,
      { ...venta, plan_id: p.id, cliente_telefono: "3109998877", recibido: 150_000 },
      p,
    );
    expect(m2.inicio).toBe(m1.fin);
    expect(m2).toMatchObject({ telefono: "3109998877", recibido: 150_000, consecutivo_recibo: "R000002" });

    const lista = await listarMensualidades();
    expect(lista).toHaveLength(1);
    expect(lista[0].id).toBe(m2.id);
    // La renovación aún no empieza, pero el vehículo está cubierto desde la primera.
    expect(lista[0].cubierta_desde).toBe(m1.inicio);
    expect((await datosPorPlaca("ABC123"))?.fin).toBe(m2.fin);

    const r = await resumenTurno(turnoId);
    expect(r.total).toBe(240_000);
    expect(r.efectivoEsperado).toBe(240_000);
  });

  it("si el vehículo cambió de dueño se crea otro cliente y el anterior no se toca", async () => {
    const p = await plan("Mes carro");
    const m1 = await venderMensualidad(cajero, turnoId, { ...venta, plan_id: p.id }, p);
    const m2 = await venderMensualidad(
      cajero,
      turnoId,
      {
        ...venta,
        plan_id: p.id,
        cliente_nombre: "Pedro Ruiz",
        cliente_tipo_documento: "CC" as const,
        cliente_documento: "10612345",
        cliente_telefono: "",
      },
      p,
    );
    expect(m2.cliente_id).not.toBe(m1.cliente_id);
    const antiguo = bp.consultar("SELECT nombre, documento, telefono FROM clientes WHERE id = ?", [
      m1.cliente_id,
    ]);
    expect(antiguo[0]).toEqual({ nombre: "María Pérez", documento: "1061000000", telefono: "3001112233" });
    // La misma persona sin teléfono en el formulario conserva el que tenía.
    const m3 = await venderMensualidad(
      cajero,
      turnoId,
      {
        ...venta,
        plan_id: p.id,
        cliente_nombre: "pedro ruiz",
        cliente_tipo_documento: "CC" as const,
        cliente_documento: "10612345",
        cliente_telefono: "",
      },
      p,
    );
    expect(m3.cliente_id).toBe(m2.cliente_id);
    expect(() => bp.base.exec("UPDATE vehiculos SET placa = 'ZZZ999' WHERE placa = 'ABC123'")).toThrow(
      /no se pueden cambiar/,
    );
  });

  it("la mensualidad solo vale para el tipo de vehículo con que se vendió", async () => {
    const p = await plan("Mes moto");
    await venderMensualidad(cajero, turnoId, { ...venta, placa: "ABC12D", plan_id: p.id }, p);
    // Con placa de moto no se puede registrar como carro, así que tampoco usa la mensualidad.
    await expect(
      registrarEntrada(cajero, turnoId, { placa: "ABC12D", tipo_vehiculo_id: CARRO }),
    ).rejects.toThrow(/placas de carro/);
  });

  it("con mensualidad vigente la salida no se cobra", async () => {
    bp.sesion = admin;
    bp.base
      .exec(`INSERT INTO tarifas (id, tipo_vehiculo_id, modalidad, valor_hora, valor_fraccion, vigente_desde)
      VALUES ('t1', '${CARRO}', 'hora_fraccion', 3000, 700, '2026-01-01T00:00:00-05:00')`);
    bp.sesion = cajero;
    const p = await plan("Mes carro");
    await venderMensualidad(cajero, turnoId, { ...venta, plan_id: p.id }, p);
    const e = await registrarEntrada(cajero, turnoId, { placa: "ABC123", tipo_vehiculo_id: CARRO });
    expect(e.suscripcion_id).not.toBeNull();
    const l = await liquidar(e, new Date(Date.parse(e.entrada_en) + 5 * 3600_000).toISOString());
    expect(l.detalle).toMatchObject({ regla: "mensualidad", total: 0 });
  });

  it("no acepta un plan de otro tipo ni fechas o valores alterados", async () => {
    const carro = await plan("Mes carro");
    const moto = await plan("Mes moto");
    await venderMensualidad(cajero, turnoId, { ...venta, plan_id: carro.id }, carro);
    await expect(venderMensualidad(cajero, turnoId, { ...venta, plan_id: moto.id }, moto)).rejects.toThrow(
      /no corresponde al tipo/,
    );
    // Un plan con el valor cambiado en la interfaz lo rechaza la base.
    await expect(
      venderMensualidad(
        cajero,
        turnoId,
        { ...venta, placa: "XYZ987", plan_id: carro.id },
        { ...carro, valor: 1 },
      ),
    ).rejects.toThrow(/valor de la mensualidad debe ser el del plan/);
    await expect(
      venderMensualidad(
        cajero,
        turnoId,
        { ...venta, placa: "XYZ987", plan_id: carro.id },
        { ...carro, dias: 60 },
      ),
    ).rejects.toThrow(/días del plan/);
  });

  it("una mensualidad vendida no se modifica y solo el administrador la anula", () => {
    bp.base.exec(`INSERT INTO clientes (id, nombre) VALUES ('c', 'C');
      INSERT INTO vehiculos (id, placa, tipo_vehiculo_id, cliente_id) VALUES ('v', 'QQQ111', '${CARRO}', 'c');`);
    const p = bp.base.prepare("SELECT id FROM planes_mensualidad WHERE nombre = 'Mes carro'").get() as {
      id: string;
    };
    bp.base
      .prepare(
        `INSERT INTO suscripciones (id, cliente_id, vehiculo_id, plan_id, inicio, fin, valor)
         VALUES ('s', 'c', 'v', ?, '2026-12-01T00:00:00-05:00', '2026-12-31T00:00:00-05:00', 120000)`,
      )
      .run(p.id);
    expect(() =>
      bp.base.exec(`INSERT INTO suscripciones (id, cliente_id, vehiculo_id, plan_id, inicio, fin, valor)
        VALUES ('s2', 'c', 'v', '${p.id}', '2026-12-15T00:00:00-05:00', '2027-01-14T00:00:00-05:00', 120000)`),
    ).toThrow(/ya tiene una mensualidad en esas fechas/);
    expect(() =>
      bp.base.exec("UPDATE suscripciones SET fin = '2027-12-31T00:00:00-05:00' WHERE id = 's'"),
    ).toThrow(/solo puede anularse/);
    expect(() => bp.base.exec("UPDATE suscripciones SET estado = 'anulada' WHERE id = 's'")).toThrow(
      /Solo el administrador/,
    );
    bp.sesion = admin;
    bp.base.exec("UPDATE suscripciones SET estado = 'anulada' WHERE id = 's'");
  });
});
