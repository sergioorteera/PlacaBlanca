import { describe, expect, it } from "vitest";
import { conexionDesdeConfig, esquemaImpresora } from "@/core/impresion/configuracion";
import { plantillaPrueba } from "@/core/impresion/plantillas";
import { columnas } from "@/core/impresion/documento";

const parqueadero = {
  nombre: "Parqueadero Centro Histórico",
  nit: "900123456-7",
  direccion: "Calle 5 # 6-20, Barrio Centro, Popayán, Cauca",
  telefono: "3001234567",
  leyenda_recibo: "Documento interno, no es factura",
};

describe("conexionDesdeConfig", () => {
  it("usa el puerto 9100 si no se indica", () => {
    expect(conexionDesdeConfig({ conexion: "red", destino: "192.168.1.50" })).toEqual({
      tipo: "red",
      host: "192.168.1.50",
      puerto: 9100,
    });
    expect(conexionDesdeConfig({ conexion: "red", destino: "impresora:9101" })).toEqual({
      tipo: "red",
      host: "impresora",
      puerto: 9101,
    });
  });
  it("devuelve null sin impresora", () => {
    expect(conexionDesdeConfig({ conexion: "ninguna", destino: "" })).toBeNull();
  });
});

describe("esquemaImpresora", () => {
  const base = { anchoPapel: 80, paginaCodigos: "PC850", numeroPaginaCodigos: 2 } as const;
  it("exige destino cuando hay impresora", () => {
    const r = esquemaImpresora.safeParse({ ...base, conexion: "usb", destino: "" });
    expect(r.success).toBe(false);
  });
  it("valida la dirección de red", () => {
    expect(
      esquemaImpresora.safeParse({ ...base, conexion: "red", destino: "192.168.1.50:9100" }).success,
    ).toBe(true);
    expect(esquemaImpresora.safeParse({ ...base, conexion: "red", destino: "no válida" }).success).toBe(
      false,
    );
  });
  it("rechaza puertos fuera de rango", () => {
    for (const destino of ["192.168.1.50:91000", "192.168.1.50:0"]) {
      const r = esquemaImpresora.safeParse({ ...base, conexion: "red", destino });
      expect(r.success, destino).toBe(false);
    }
  });
  it("acepta sin impresora", () => {
    expect(esquemaImpresora.safeParse({ ...base, conexion: "ninguna", destino: "" }).success).toBe(true);
  });
});

describe("plantillaPrueba", () => {
  for (const ancho of [58, 80] as const) {
    it(`ningún renglón pasa del ancho en ${ancho} mm, ni con letra doble`, () => {
      const lineas = plantillaPrueba(parqueadero, ancho, "2026-12-15T14:30:00-05:00");
      for (const l of lineas) {
        if (l.tipo === "texto") {
          expect(l.texto.length, l.texto).toBeLessThanOrEqual(columnas(ancho, l.tamano ?? 1));
        }
      }
    });
  }
  it("incluye tildes, código de barras, QR y corte al final", () => {
    const lineas = plantillaPrueba(parqueadero, 80, "2026-12-15T14:30:00-05:00");
    const tipos = lineas.map((l) => l.tipo);
    expect(tipos).toContain("barras");
    expect(tipos).toContain("qr");
    expect(tipos.at(-1)).toBe("corte");
    expect(lineas.some((l) => l.tipo === "texto" && l.texto.includes("ñ"))).toBe(true);
    expect(lineas.some((l) => l.tipo === "texto" && l.texto.includes("15/12/2026 14:30"))).toBe(true);
  });
});
