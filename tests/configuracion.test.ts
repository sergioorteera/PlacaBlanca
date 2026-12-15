import { describe, expect, it } from "vitest";
import {
  type TarifaForm,
  esquemaNuevoUsuario,
  esquemaParqueadero,
  esquemaTarifa,
  resumenTarifa,
} from "@/core/configuracion/esquemas";
import { formatearPesos } from "@/core/dinero";

const base: TarifaForm = {
  tipo_vehiculo_id: "carro",
  modalidad: "hora_fraccion",
  valor_minuto: 0,
  valor_hora: 3000,
  minutos_fraccion: 15,
  valor_fraccion: 800,
  horas_plena: 24,
  valor_plena: 0,
  minutos_gracia: 5,
  cobro_minimo: 0,
  tope_dia: 25000,
  nocturna: false,
  valor_nocturno: null,
  hora_inicio_nocturno: null,
  hora_fin_nocturno: null,
  redondeo: 50,
  vigente_desde: "2026-12-15T10:00:00-05:00",
};
const errores = (t: Partial<TarifaForm>) => {
  const r = esquemaTarifa.safeParse({ ...base, ...t });
  return r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
};

describe("esquemaTarifa", () => {
  it("acepta una tarifa de hora y fracción completa", () => {
    expect(errores({})).toEqual([]);
  });
  it("exige los valores de la modalidad elegida", () => {
    expect(errores({ valor_hora: 0 })).toContain("valor_hora");
    expect(errores({ modalidad: "minuto" })).toContain("valor_minuto");
    expect(errores({ modalidad: "minuto", valor_minuto: 50 })).toEqual([]);
    expect(errores({ modalidad: "plena" })).toContain("valor_plena");
  });
  it("rechaza decimales y negativos", () => {
    expect(errores({ valor_hora: 3000.5 })).toContain("valor_hora");
    expect(errores({ valor_fraccion: -1 })).toContain("valor_fraccion");
  });
  it("la franja nocturna necesita valor y horas distintas", () => {
    expect(errores({ nocturna: true })).toEqual(
      expect.arrayContaining(["valor_nocturno", "hora_inicio_nocturno", "hora_fin_nocturno"]),
    );
    expect(
      errores({
        nocturna: true,
        valor_nocturno: 5000,
        hora_inicio_nocturno: "19:00",
        hora_fin_nocturno: "19:00",
      }),
    ).toContain("hora_fin_nocturno");
    expect(
      errores({
        nocturna: true,
        valor_nocturno: 5000,
        hora_inicio_nocturno: "19:00",
        hora_fin_nocturno: "06:00",
      }),
    ).toEqual([]);
    expect(errores({ nocturna: true, valor_nocturno: 5000, hora_inicio_nocturno: "25:00" })).toContain(
      "hora_inicio_nocturno",
    );
  });
  it("el tope no puede ser menor que el mínimo", () => {
    expect(errores({ cobro_minimo: 3000, tope_dia: 2000 })).toContain("tope_dia");
  });
});

describe("resumenTarifa", () => {
  it("describe cada modalidad en español", () => {
    expect(resumenTarifa(base, formatearPesos)).toBe("$ 3.000 la primera hora y $ 800 cada 15 min");
    expect(resumenTarifa({ ...base, modalidad: "minuto", valor_minuto: 60 }, formatearPesos)).toBe(
      "$ 60 por minuto",
    );
    expect(resumenTarifa({ ...base, modalidad: "plena", valor_plena: 20000 }, formatearPesos)).toBe(
      "$ 20.000 cada 24 horas",
    );
  });
});

describe("esquemaNuevoUsuario", () => {
  it("normaliza el usuario a minúsculas", () => {
    const r = esquemaNuevoUsuario.parse({
      nombre: "Ana",
      usuario: " Ana.Caja ",
      clave: "1234",
      rol: "cajero",
    });
    expect(r.usuario).toBe("ana.caja");
  });
  it("rechaza usuarios con espacios o tildes y claves cortas", () => {
    expect(
      esquemaNuevoUsuario.safeParse({ nombre: "A", usuario: "ana maría", clave: "1234", rol: "cajero" })
        .success,
    ).toBe(false);
    expect(
      esquemaNuevoUsuario.safeParse({ nombre: "A", usuario: "ana", clave: "123", rol: "cajero" }).success,
    ).toBe(false);
  });
});

describe("esquemaParqueadero", () => {
  it("exige nombre y limita el bloqueo", () => {
    const ok = {
      nombre: "P",
      nit: "",
      direccion: "",
      telefono: "",
      leyenda_recibo: "x",
      minutos_bloqueo: 15,
    };
    expect(esquemaParqueadero.safeParse(ok).success).toBe(true);
    expect(esquemaParqueadero.safeParse({ ...ok, nombre: " " }).success).toBe(false);
    expect(esquemaParqueadero.safeParse({ ...ok, minutos_bloqueo: 1000 }).success).toBe(false);
  });
});
