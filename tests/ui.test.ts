import { describe, expect, it } from "vitest";
import { mensajeError, numeroDe } from "@/ui/componentes";

describe("numeroDe", () => {
  it("no multiplica los decimales", () => {
    expect(numeroDe("62.5")).toBe(62.5);
    expect(numeroDe("3000")).toBe(3000);
    expect(numeroDe("")).toBeNull();
    expect(numeroDe("abc")).toBeNull();
  });
});

describe("mensajeError", () => {
  it("traduce las restricciones de la base", () => {
    expect(mensajeError("Error de base de datos: UNIQUE constraint failed: medios_pago.nombre")).toBe(
      "Ya existe un registro con ese nombre.",
    );
    expect(mensajeError("Error de base de datos: La franja nocturna necesita valor")).toBe(
      "La franja nocturna necesita valor",
    );
    expect(mensajeError(new Error("Debe iniciar sesión"))).toBe("Debe iniciar sesión");
  });
});
