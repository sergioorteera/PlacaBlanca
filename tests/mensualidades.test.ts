import { describe, expect, it } from "vitest";
import {
  diasRestantes,
  estadoMensualidad,
  inicioDelDia,
  periodoNuevo,
  sumarDias,
  ultimoDia,
} from "@/core/mensualidades/vigencia";

const Z = "-05:00";

describe("vigencia de mensualidades", () => {
  it("suma días de calendario y cruza meses y años", () => {
    expect(sumarDias(`2026-12-15T00:00:00${Z}`, 30)).toBe(`2027-01-14T00:00:00${Z}`);
    expect(sumarDias(`2028-02-28T00:00:00${Z}`, 1)).toBe(`2028-02-29T00:00:00${Z}`);
    expect(inicioDelDia(`2026-12-15T23:59:59${Z}`)).toBe(`2026-12-15T00:00:00${Z}`);
  });

  it("una mensualidad nueva empieza hoy", () => {
    expect(periodoNuevo(`2026-12-15T14:30:00${Z}`, 30, null)).toEqual({
      inicio: `2026-12-15T00:00:00${Z}`,
      fin: `2027-01-14T00:00:00${Z}`,
    });
    expect(ultimoDia(`2027-01-14T00:00:00${Z}`)).toBe("13/01/2027");
  });

  it("renovar antes de vencer encadena el periodo; después de vencer empieza hoy", () => {
    expect(periodoNuevo(`2026-12-15T14:30:00${Z}`, 30, `2026-12-20T00:00:00${Z}`).inicio).toBe(
      `2026-12-20T00:00:00${Z}`,
    );
    expect(periodoNuevo(`2026-12-15T14:30:00${Z}`, 30, `2026-12-10T00:00:00${Z}`).inicio).toBe(
      `2026-12-15T00:00:00${Z}`,
    );
    expect(() => periodoNuevo(`2026-12-15T14:30:00${Z}`, 0, null)).toThrow();
  });

  it("calcula el estado y los días restantes", () => {
    const s = {
      inicio: `2026-12-01T00:00:00${Z}`,
      fin: `2026-12-31T00:00:00${Z}`,
      estado: "vigente" as const,
    };
    expect(estadoMensualidad(s, `2026-12-10T08:00:00${Z}`)).toBe("vigente");
    expect(estadoMensualidad(s, `2026-12-27T08:00:00${Z}`)).toBe("por_vencer");
    expect(diasRestantes(s.fin, `2026-12-27T08:00:00${Z}`)).toBe(4);
    expect(estadoMensualidad(s, `2026-12-31T00:00:00${Z}`)).toBe("vencida");
    expect(estadoMensualidad(s, `2026-11-30T08:00:00${Z}`)).toBe("futura");
    expect(estadoMensualidad({ ...s, estado: "anulada" }, `2026-12-10T08:00:00${Z}`)).toBe("anulada");
  });
});
