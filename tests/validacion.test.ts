/** Reglas de datos colombianos: NIT, documentos, teléfonos, nombres y placas. */
import { describe, expect, it } from "vitest";
import {
  digitoVerificacion,
  validarDocumento,
  validarNit,
  validarNitOCedula,
  validarNombrePersona,
  validarTelefono,
} from "@/core/validacion/colombia";
import { clasePorTipo, validarPlacaParaTipo } from "@/core/operacion/placas";
import { digitosDe, formatearMiles } from "@/ui/entradas";

describe("NIT", () => {
  it("calcula el dígito de verificación como la DIAN", () => {
    expect(digitoVerificacion("800197268")).toBe(4); // DIAN
    expect(digitoVerificacion("890903938")).toBe(8); // Bancolombia
    expect(digitoVerificacion("899999068")).toBe(1); // Ecopetrol
  });
  it("exige el dígito correcto", () => {
    expect(validarNit("800197268-4")).toBeNull();
    expect(validarNit("800.197.268-4")).toBeNull();
    expect(validarNit("800197268-5")).toMatch(/es 4/);
    expect(validarNit("800197268")).toMatch(/dígito de verificación/);
  });
  it("el parqueadero puede usar NIT o cédula", () => {
    expect(validarNitOCedula("")).toBeNull();
    expect(validarNitOCedula("1061234567")).toBeNull();
    expect(validarNitOCedula("890903938-8")).toBeNull();
    expect(validarNitOCedula("123456789012345")).not.toBeNull();
    expect(validarNitOCedula("ABC")).not.toBeNull();
  });
});

describe("documentos", () => {
  it("valida según el tipo", () => {
    expect(validarDocumento("CC", "1.061.234.567")).toBeNull();
    expect(validarDocumento("CC", "12345678901")).not.toBeNull();
    expect(validarDocumento("CC", "12A45")).not.toBeNull();
    expect(validarDocumento("PA", "ab123456")).toBeNull();
    expect(validarDocumento("TI", "1061234567")).toBeNull();
    expect(validarDocumento("NIT", "890903938-8")).toBeNull();
    expect(validarDocumento("CC", "")).toBeNull();
  });
});

describe("teléfonos", () => {
  it("celular y fijo de 10 dígitos", () => {
    expect(validarTelefono("300 123 4567")).toBeNull();
    expect(validarTelefono("6028201234")).toBeNull();
    expect(validarTelefono("8201234")).toMatch(/10 dígitos/);
    expect(validarTelefono("5001234567")).toMatch(/empieza por 3/);
    expect(validarTelefono("")).toBeNull();
  });
});

describe("nombres", () => {
  it("solo letras", () => {
    expect(validarNombrePersona("María José Ñañez-O'Neil")).toBeNull();
    expect(validarNombrePersona("Juan123")).not.toBeNull();
    expect(validarNombrePersona("J")).not.toBeNull();
  });
});

describe("placas por tipo de vehículo", () => {
  it("reconoce el tipo por el nombre", () => {
    expect(clasePorTipo("Carro")).toBe("carro");
    expect(clasePorTipo("Camioneta")).toBe("carro");
    expect(clasePorTipo("Motocicleta")).toBe("moto");
    expect(clasePorTipo("Bicicleta")).toBeNull();
  });
  it("carro y moto con sus formatos; bicicleta con código libre", () => {
    expect(validarPlacaParaTipo("ABC123", "Carro")).toBeNull();
    expect(validarPlacaParaTipo("R12345", "Carro")).toBeNull();
    expect(validarPlacaParaTipo("CD1234", "Carro")).toBeNull();
    expect(validarPlacaParaTipo("ABC12D", "Carro")).toMatch(/tres letras y tres números/);
    expect(validarPlacaParaTipo("ABC12D", "Moto")).toBeNull();
    expect(validarPlacaParaTipo("ABC12", "Moto")).toBeNull();
    expect(validarPlacaParaTipo("123ABC", "Moto")).toBeNull();
    expect(validarPlacaParaTipo("ABC123", "Moto")).toMatch(/moto/);
    expect(validarPlacaParaTipo("B0042", "Bicicleta")).toBeNull();
  });
});

describe("campos de números", () => {
  it("formatea pesos con punto de miles", () => {
    expect(formatearMiles("1234567")).toBe("1.234.567");
    expect(formatearMiles("")).toBe("");
  });
  it("deja solo dígitos, sin ceros a la izquierda y con un máximo", () => {
    expect(digitosDe("$ 1.500", 8)).toBe("1500");
    expect(digitosDe("0007", 8)).toBe("7");
    expect(digitosDe("123456789", 8)).toBe("12345678");
    expect(digitosDe("0", 8)).toBe("0");
    expect(digitosDe("abc", 8)).toBe("");
  });
});

describe("datos guardados y empresas", () => {
  it("acepta el teléfono con +57 y nombres de empresas", async () => {
    const { normalizarTelefono, validarNombreCliente } = await import("@/core/validacion/colombia");
    expect(normalizarTelefono("+57 300 123 4567")).toBe("3001234567");
    expect(validarTelefono("+57 300 123 4567")).toBeNull();
    expect(validarNombreCliente("Comercializadora 2000 S.A.S.")).toBeNull();
    expect(validarNombreCliente("Taller & Cía")).toBeNull();
    expect(validarNombreCliente("123")).not.toBeNull();
  });
});
