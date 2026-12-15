import { describe, expect, it } from "vitest";
import {
  SinTarifa,
  type TarifaCobro,
  calcularCobro,
  formatearDuracion,
  minutosEntre,
  minutosNocturnos,
} from "@/core/operacion/cobro";

const base: TarifaCobro = {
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
  valor_nocturno: null,
  hora_inicio_nocturno: null,
  hora_fin_nocturno: null,
  redondeo: 1,
};

const f = (hhmm: string, dia = 15) => `2026-12-${String(dia).padStart(2, "0")}T${hhmm}:00-05:00`;
const cobrar = (entrada: string, salida: string, cambios: Partial<TarifaCobro> = {}) =>
  calcularCobro({ entrada, salida, tarifa: { ...base, ...cambios } });

describe("minutos y duración", () => {
  it("cuenta cualquier fracción de minuto como minuto completo", () => {
    expect(minutosEntre("2026-12-15T10:00:00-05:00", "2026-12-15T10:00:01-05:00")).toBe(1);
    expect(minutosEntre(f("10:00"), f("10:30"))).toBe(30);
    expect(minutosEntre(f("10:30"), f("10:00"))).toBe(0);
  });
  it("respeta la zona horaria de cada fecha", () => {
    expect(minutosEntre("2026-12-15T10:00:00-05:00", "2026-12-15T15:30:00Z")).toBe(30);
  });
  it("formatea la duración", () => {
    expect(formatearDuracion(45)).toBe("45 min");
    expect(formatearDuracion(125)).toBe("2 h 05 min");
    expect(formatearDuracion(1440 + 180)).toBe("1 día 3 h 00 min");
  });
});

describe("reglas previas a la tarifa", () => {
  it("con mensualidad vigente no cobra, aunque no haya tarifa", () => {
    const d = calcularCobro({
      entrada: f("08:00"),
      salida: f("18:00"),
      tarifa: null,
      mensualidadVigente: true,
    });
    expect(d.total).toBe(0);
    expect(d.regla).toBe("mensualidad");
  });
  it("dentro de la gracia no cobra; un minuto después sí", () => {
    expect(cobrar(f("10:00"), f("10:05")).regla).toBe("gracia");
    expect(cobrar(f("10:00"), f("10:05")).total).toBe(0);
    expect(cobrar(f("10:00"), f("10:06")).total).toBe(3000);
  });
  it("sin tarifa ni mensualidad lanza un error claro", () => {
    expect(() => calcularCobro({ entrada: f("10:00"), salida: f("11:00"), tarifa: null })).toThrow(SinTarifa);
  });
});

describe("modalidades", () => {
  it("hora y fracción", () => {
    expect(cobrar(f("10:00"), f("11:00")).total).toBe(3000);
    expect(cobrar(f("10:00"), f("11:01")).total).toBe(3700);
    expect(cobrar(f("10:00"), f("11:15")).total).toBe(3700);
    expect(cobrar(f("10:00"), f("11:16")).total).toBe(4400);
    expect(cobrar(f("10:00"), f("12:35")).lineas[1].concepto).toBe("Primera hora + 7 fracciones de 15 min");
  });
  it("por minuto", () => {
    expect(cobrar(f("10:00"), f("10:47"), { modalidad: "minuto", valor_minuto: 60 }).total).toBe(2820);
  });
  it("plena de 12 horas", () => {
    const t = { modalidad: "plena", valor_plena: 8000, horas_plena: 12 } as const;
    expect(cobrar(f("08:00"), f("19:59"), t).total).toBe(8000);
    expect(cobrar(f("08:00"), f("20:01"), t).total).toBe(16000);
  });
});

describe("franja nocturna", () => {
  const noche = { valor_nocturno: 6000, hora_inicio_nocturno: "19:00", hora_fin_nocturno: "07:00" };

  it("calcula los minutos de franjas que pasan la medianoche", () => {
    const desde = 19 * 60; // 19:00 del día 0
    expect(minutosNocturnos(desde, desde + 12 * 60, "19:00", "07:00")).toEqual([720]);
    expect(minutosNocturnos(desde - 60, desde + 60, "19:00", "07:00")).toEqual([60]);
    // De 06:00 a 20:00: una hora al final de una noche y otra al inicio de la siguiente.
    expect(minutosNocturnos(6 * 60, 20 * 60, "19:00", "07:00")).toEqual([60, 60]);
  });

  it("toda la noche cuesta el valor nocturno", () => {
    const d = cobrar(f("19:30"), f("06:30", 16), noche);
    expect(d.total).toBe(6000);
    expect(d.lineas[1].concepto).toBe("Tarifa nocturna");
  });

  it("parte del día se cobra normal y la noche con su valor", () => {
    // 17:00 a 06:00: 2 horas de día (3000 + 4 x 700) + noche.
    const d = cobrar(f("17:00"), f("06:00", 16), noche);
    expect(d.total).toBe(3000 + 4 * 700 + 6000);
  });

  it("no se aplica si cobrar normal sale más barato", () => {
    // 18:30 a 19:30 cuesta 3000 normal; con noche serían 3000 + 6000.
    expect(cobrar(f("18:30"), f("19:30"), noche).total).toBe(3000);
  });

  it("una franja dentro del mismo día (22:00 a 23:59)", () => {
    // Normal serían 3000 + 8 x 700 = 8600; con la franja, 1 hora de día + 2000.
    const d = cobrar(f("21:00"), f("23:59"), {
      valor_nocturno: 2000,
      hora_inicio_nocturno: "22:00",
      hora_fin_nocturno: "23:59",
    });
    expect(d.total).toBe(3000 + 2000);
  });
});

describe("tope, mínimo y redondeo", () => {
  it("aplica el tope por cada bloque de 24 horas", () => {
    // 2 días y 1 hora: 2 topes + 1 hora.
    const d = cobrar(f("08:00"), f("09:00", 17), { tope_dia: 20000 });
    expect(d.total).toBe(20000 + 20000 + 3000);
    expect(d.lineas.map((l) => l.concepto)).toEqual([
      "Tiempo: 2 días 1 h 00 min",
      "Día 1: Tope diario",
      "Día 2: Tope diario",
      "Día 3: Primera hora",
    ]);
  });

  it("aplica el cobro mínimo", () => {
    const d = cobrar(f("10:00"), f("10:20"), { modalidad: "minuto", valor_minuto: 50, cobro_minimo: 2000 });
    expect(d.total).toBe(2000);
    expect(d.lineas.at(-1)).toEqual({ concepto: "Ajuste al cobro mínimo", valor: 1000 });
  });

  it("redondea hacia arriba al múltiplo", () => {
    const t = { modalidad: "minuto", valor_minuto: 33 } as const;
    expect(cobrar(f("10:00"), f("10:10"), { ...t, redondeo: 50 }).total).toBe(350);
    expect(cobrar(f("10:00"), f("10:10"), { ...t, redondeo: 100 }).total).toBe(400);
    expect(cobrar(f("10:00"), f("10:10"), { ...t, redondeo: 1 }).total).toBe(330);
  });

  it("las líneas del detalle suman el total", () => {
    const d = cobrar(f("17:13"), f("09:41", 18), {
      tope_dia: 15000,
      cobro_minimo: 2000,
      redondeo: 100,
      valor_fraccion: 733,
      valor_nocturno: 6000,
      hora_inicio_nocturno: "19:00",
      hora_fin_nocturno: "07:00",
    });
    expect(d.lineas.reduce((s, l) => s + l.valor, 0)).toBe(d.total);
    expect(d.total % 100).toBe(0);
  });
});
