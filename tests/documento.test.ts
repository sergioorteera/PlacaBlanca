import { describe, expect, it } from "vitest";
import { columnas, dosColumnas, partirTexto, vistaPrevia } from "@/core/impresion/documento";

describe("columnas", () => {
  it("usa 48 columnas en 80 mm y 32 en 58 mm", () => {
    expect(columnas(80)).toBe(48);
    expect(columnas(58)).toBe(32);
  });
  it("divide a la mitad con letra doble", () => {
    expect(columnas(80, 2)).toBe(24);
  });
});

describe("dosColumnas", () => {
  it("llena exactamente el ancho", () => {
    const l = dosColumnas("Total", "$ 12.500", 32);
    expect(l).toHaveLength(32);
    expect(l.startsWith("Total")).toBe(true);
    expect(l.endsWith("$ 12.500")).toBe(true);
  });
  it("recorta el texto de la izquierda si no cabe", () => {
    const l = dosColumnas("Una descripción demasiado larga para el papel", "$ 1.000", 20);
    expect(l).toHaveLength(20);
    expect(l.endsWith(" $ 1.000")).toBe(true);
  });
});

describe("partirTexto", () => {
  it("no corta palabras si caben", () => {
    expect(partirTexto("Documento interno, no es factura", 12)).toEqual([
      "Documento",
      "interno, no",
      "es factura",
    ]);
  });
  it("corta palabras más largas que el renglón", () => {
    expect(partirTexto("ABCDEFGHIJ", 4)).toEqual(["ABCD", "EFGH", "IJ"]);
  });
  it("respeta saltos de línea", () => {
    expect(partirTexto("uno\ndos", 10)).toEqual(["uno", "dos"]);
  });
});

describe("vistaPrevia", () => {
  it("centra el texto y marca el corte", () => {
    const v = vistaPrevia(
      [{ tipo: "texto", texto: "HOLA", alineacion: "centro" }, { tipo: "corte" }],
      58,
    ).split("\n");
    expect(v[0]).toBe(" ".repeat(14) + "HOLA");
    expect(v[1].startsWith("✂")).toBe(true);
  });

  it("la letra grande ocupa el doble y se centra sobre todo el papel", () => {
    const [v] = vistaPrevia([{ tipo: "texto", texto: "PARQUEO", tamano: 2, alineacion: "centro" }], 80).split(
      "\n",
    );
    // 7 letras al doble = 13 columnas con los espacios; centradas en 48.
    expect(v).toBe(" ".repeat(17) + "P A R Q U E O");
  });
});

describe("partirTexto con espacios de alineación", () => {
  it("respeta los espacios si el renglón cabe", () => {
    const l = dosColumnas("Total", "$ 5.000", 20);
    expect(partirTexto(l, 20)).toEqual([l]);
  });
});
