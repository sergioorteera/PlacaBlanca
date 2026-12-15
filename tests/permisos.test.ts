import { describe, expect, it } from "vitest";
import { SinPermiso, exigir, puede } from "@/core/permisos";

const admin = { usuario_id: "a", nombre: "Ana", usuario: "ana", rol: "admin" } as const;
const cajero = { usuario_id: "c", nombre: "Carlos", usuario: "carlos", rol: "cajero" } as const;

describe("permisos por rol", () => {
  it("el cajero solo opera", () => {
    expect(puede(cajero, "operar")).toBe(true);
    for (const a of ["configurar", "gestionar_usuarios", "anular", "ver_contabilidad"] as const) {
      expect(puede(cajero, a), a).toBe(false);
    }
  });
  it("el administrador puede todo", () => {
    for (const a of ["operar", "configurar", "gestionar_usuarios", "anular", "ver_contabilidad"] as const) {
      expect(puede(admin, a), a).toBe(true);
    }
  });
  it("sin sesión no puede nada", () => {
    expect(puede(null, "operar")).toBe(false);
    expect(() => exigir(null, "operar")).toThrow("Debe iniciar sesión");
  });
  it("exigir lanza SinPermiso y devuelve la sesión si puede", () => {
    expect(() => exigir(cajero, "configurar")).toThrow(SinPermiso);
    expect(exigir(admin, "configurar")).toBe(admin);
  });
});
