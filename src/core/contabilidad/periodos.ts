/**
 * Rangos de fechas de los reportes. Las fechas se guardan como texto ISO con la hora local
 * (2026-12-15T14:30:00-05:00), así que un día se filtra comparando el texto:
 * fecha >= "2026-12-01" y fecha < "2026-12-16" toma del 1 al 15 de diciembre.
 */

/** Día en formato AAAA-MM-DD (lo que entrega un <input type="date">). */
export type Dia = string;

export interface Rango {
  desde: Dia;
  /** Incluido. */
  hasta: Dia;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

function aDia(f: Date): Dia {
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

function desdeDia(d: Dia): Date {
  const [a, m, dd] = d.split("-").map(Number);
  return new Date(a, m - 1, dd);
}

export function esDia(d: string): d is Dia {
  if (!DIA.test(d)) return false;
  return aDia(desdeDia(d)) === d;
}

export function diaSiguiente(d: Dia): Dia {
  const f = desdeDia(d);
  f.setDate(f.getDate() + 1);
  return aDia(f);
}

/** Límites para filtrar: fecha >= desde y fecha < hastaExclusivo. */
export function limites(r: Rango): { desde: string; hastaExclusivo: string } {
  return { desde: r.desde, hastaExclusivo: diaSiguiente(r.hasta) };
}

export function validarRango(r: Rango): string | null {
  if (!esDia(r.desde) || !esDia(r.hasta)) return "Elija las dos fechas";
  if (r.desde > r.hasta) return "La fecha inicial es posterior a la final";
  return null;
}

/** Los días del rango, en orden. */
export function diasDelRango(r: Rango): Dia[] {
  const dias: Dia[] = [];
  for (let d = r.desde; d <= r.hasta; d = diaSiguiente(d)) dias.push(d);
  return dias;
}

export type RangoRapido = "hoy" | "ayer" | "semana" | "mes" | "mes_anterior";

export const NOMBRE_RANGO: Record<RangoRapido, string> = {
  hoy: "Hoy",
  ayer: "Ayer",
  semana: "Últimos 7 días",
  mes: "Este mes",
  mes_anterior: "Mes anterior",
};

export function rangoRapido(tipo: RangoRapido, hoy = new Date()): Rango {
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const dia = (delta: number) => {
    const f = new Date(base);
    f.setDate(f.getDate() + delta);
    return aDia(f);
  };
  switch (tipo) {
    case "hoy":
      return { desde: dia(0), hasta: dia(0) };
    case "ayer":
      return { desde: dia(-1), hasta: dia(-1) };
    case "semana":
      return { desde: dia(-6), hasta: dia(0) };
    case "mes":
      return { desde: aDia(new Date(base.getFullYear(), base.getMonth(), 1)), hasta: dia(0) };
    case "mes_anterior":
      return {
        desde: aDia(new Date(base.getFullYear(), base.getMonth() - 1, 1)),
        hasta: aDia(new Date(base.getFullYear(), base.getMonth(), 0)),
      };
  }
}

/** "2026-12-15" -> "15/12/2026". */
export function formatearDia(d: Dia): string {
  const [a, m, dd] = d.split("-");
  return `${dd}/${m}/${a}`;
}

/** Texto del rango para títulos y nombres de archivo. */
export function describirRango(r: Rango): string {
  return r.desde === r.hasta ? formatearDia(r.desde) : `${formatearDia(r.desde)} a ${formatearDia(r.hasta)}`;
}
