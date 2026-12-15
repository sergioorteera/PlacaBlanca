import { describe, expect, it } from "vitest";
import { formatearPesos } from "../src/core/dinero";
import { aIsoConZona, formatearFechaHora } from "../src/core/fechas";
import { nuevoId } from "../src/core/ids";

describe("formatearPesos", () => {
  it("usa punto de miles y sin decimales", () => {
    expect(formatearPesos(0)).toBe("$ 0");
    expect(formatearPesos(800)).toBe("$ 800");
    expect(formatearPesos(12500)).toBe("$ 12.500");
    expect(formatearPesos(1250000)).toBe("$ 1.250.000");
    expect(formatearPesos(-3000)).toBe("-$ 3.000");
  });
  it("rechaza valores con decimales", () => {
    expect(() => formatearPesos(10.5)).toThrow();
  });
});

describe("fechas", () => {
  it("genera ISO 8601 con la zona del equipo", () => {
    const iso = aIsoConZona(new Date());
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    // Representa el mismo instante.
    expect(Math.abs(Date.parse(iso) - Date.now())).toBeLessThan(2000);
  });
  it("muestra la hora local escrita en el texto", () => {
    expect(formatearFechaHora("2026-12-15T14:05:00-05:00")).toBe("15/12/2026 14:05");
  });
});

describe("nuevoId", () => {
  it("genera UUID v7 ordenables", () => {
    const a = nuevoId();
    const b = nuevoId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});
