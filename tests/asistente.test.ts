/** Asistente de primer uso: deja el parqueadero listo para operar en una sola transacción. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calcularCobro } from "@/core/operacion/cobro";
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
  },
}));

const { completarAsistente, obtenerParqueadero, omitirAsistente } =
  await import("@/data/repositorios/parqueadero");
const { listarTarifas } = await import("@/data/repositorios/tarifas");
const { listarTiposVehiculo } = await import("@/data/repositorios/catalogos");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const MOTO = "01a276ff-b802-7a75-94ce-5cda2c7214e3";
const BICI = "01a276ff-b803-7343-a02f-9d9afc956624";

const vehiculo = (id: string, nombre: string, recibe: boolean, valor_hora = 3000) => ({
  tipo_vehiculo_id: id,
  nombre,
  recibe,
  cupos: recibe ? 20 : 0,
  valor_hora,
  minutos_fraccion: 15,
  valor_fraccion: 700,
});

beforeEach(() => {
  bp = baseDePrueba();
  bp.base.exec(`INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en)
    VALUES ('admin', 'Ana', 'ana', 'x', 'admin', 'x'), ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x')`);
  bp.sesion = admin;
});

describe("asistente de primer uso", () => {
  it("una base nueva empieza con el asistente pendiente", async () => {
    expect((await obtenerParqueadero()).asistente_completado).toBe(0);
  });

  it("guarda parqueadero, cupos, tipos que no se reciben y tarifas", async () => {
    await completarAsistente(admin, {
      nombre: "Parqueadero La 5ta",
      nit: "900123",
      direccion: "Calle 5",
      telefono: "",
      vehiculos: [
        vehiculo(CARRO, "Carro", true),
        vehiculo(MOTO, "Moto", true, 1500),
        vehiculo(BICI, "Bicicleta", false),
      ],
    });
    const p = await obtenerParqueadero();
    expect(p).toMatchObject({ nombre: "Parqueadero La 5ta", nit: "900123", asistente_completado: 1 });
    const tipos = await listarTiposVehiculo();
    expect(tipos.find((t) => t.id === BICI)?.activo).toBe(0);
    expect(tipos.find((t) => t.id === CARRO)?.cupos).toBe(20);
    const tarifas = await listarTarifas();
    expect(tarifas.map((t) => [t.tipo_vehiculo, t.valor_hora])).toEqual([
      ["Carro", 3000],
      ["Moto", 1500],
    ]);
    // La tarifa queda lista para cobrar: 1 h 20 min = hora + 2 fracciones.
    const t = tarifas[0];
    const c = calcularCobro({
      entrada: "2026-12-15T10:00:00-05:00",
      salida: "2026-12-15T11:20:00-05:00",
      tarifa: { ...t, valor_nocturno: null, hora_inicio_nocturno: null, hora_fin_nocturno: null },
      mensualidadVigente: false,
    });
    expect(c.total).toBe(4400);
  });

  it("exige nombre, al menos un vehículo y precios", async () => {
    const base = { nombre: "X", nit: "", direccion: "", telefono: "" };
    await expect(
      completarAsistente(admin, { ...base, nombre: " ", vehiculos: [vehiculo(CARRO, "Carro", true)] }),
    ).rejects.toThrow();
    await expect(
      completarAsistente(admin, { ...base, vehiculos: [vehiculo(CARRO, "Carro", false)] }),
    ).rejects.toThrow();
    await expect(
      completarAsistente(admin, { ...base, vehiculos: [vehiculo(CARRO, "Carro", true, 0)] }),
    ).rejects.toThrow();
    await expect(
      completarAsistente(cajero, { ...base, vehiculos: [vehiculo(CARRO, "Carro", true)] }),
    ).rejects.toThrow(/permiso/i);
    expect((await obtenerParqueadero()).asistente_completado).toBe(0);
  });

  it("no valida los campos ocultos de los vehículos que no se reciben", async () => {
    const moto = { ...vehiculo(MOTO, "Moto", false), cupos: -1, minutos_fraccion: 0, valor_hora: 0 };
    await completarAsistente(admin, {
      nombre: "X",
      nit: "",
      direccion: "",
      telefono: "",
      vehiculos: [vehiculo(CARRO, "Carro", true), moto],
    });
    const tipos = await listarTiposVehiculo();
    expect(tipos.find((t) => t.id === MOTO)).toMatchObject({ activo: 0, cupos: 0 });
  });

  it("se puede omitir", async () => {
    await omitirAsistente(admin);
    expect((await obtenerParqueadero()).asistente_completado).toBe(1);
  });
});
