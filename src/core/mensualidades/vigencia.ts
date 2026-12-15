/**
 * Fechas de las mensualidades. Una mensualidad va desde las 00:00 del día de inicio hasta las
 * 00:00 del día siguiente al último (fin exclusivo), en la zona horaria del parqueadero.
 * Renovar antes de que venza encadena el periodo nuevo al final del vigente: no se pierden días.
 */

const MS_DIA = 86_400_000;

function partes(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T.*?([+-]\d{2}:\d{2}|Z)$/.exec(iso);
  if (!m) throw new Error(`Fecha inválida: ${iso}`);
  return { a: Number(m[1]), mes: Number(m[2]), d: Number(m[3]), zona: m[4] === "Z" ? "+00:00" : m[4] };
}

/** Las 00:00 del mismo día, conservando la zona: "2026-12-15T14:30:00-05:00" -> "2026-12-15T00:00:00-05:00". */
export function inicioDelDia(iso: string): string {
  const p = partes(iso);
  return `${String(p.a).padStart(4, "0")}-${String(p.mes).padStart(2, "0")}-${String(p.d).padStart(2, "0")}T00:00:00${p.zona}`;
}

/** Suma días de calendario a una fecha a las 00:00, conservando la zona. */
export function sumarDias(iso: string, dias: number): string {
  const p = partes(iso);
  const f = new Date(Date.UTC(p.a, p.mes - 1, p.d) + dias * MS_DIA);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}T00:00:00${p.zona}`;
}

export interface Periodo {
  inicio: string;
  fin: string;
}

/**
 * Periodo de una mensualidad nueva o renovada. Si el vehículo ya tiene una vigente, empieza
 * cuando esa termina; si no, hoy.
 */
export function periodoNuevo(ahora: string, dias: number, finVigente: string | null): Periodo {
  if (!Number.isInteger(dias) || dias <= 0) throw new Error("Los días del plan deben ser un entero positivo");
  const hoy = inicioDelDia(ahora);
  const inicio = finVigente && Date.parse(finVigente) > Date.parse(hoy) ? inicioDelDia(finVigente) : hoy;
  return { inicio, fin: sumarDias(inicio, dias) };
}

export type EstadoMensualidad = "futura" | "vigente" | "por_vencer" | "vencida" | "anulada";

/** Días antes del vencimiento en que se avisa. */
export const DIAS_AVISO = 5;

export function diasRestantes(fin: string, ahora: string): number {
  return Math.ceil((Date.parse(fin) - Date.parse(ahora)) / MS_DIA);
}

export function estadoMensualidad(
  s: { inicio: string; fin: string; estado: "vigente" | "vencida" | "anulada" },
  ahora: string,
): EstadoMensualidad {
  if (s.estado === "anulada") return "anulada";
  const t = Date.parse(ahora);
  if (t >= Date.parse(s.fin)) return "vencida";
  if (t < Date.parse(s.inicio)) return "futura";
  return diasRestantes(s.fin, ahora) <= DIAS_AVISO ? "por_vencer" : "vigente";
}

export const NOMBRE_ESTADO_MENSUALIDAD: Record<EstadoMensualidad, string> = {
  futura: "Programada",
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencida: "Vencida",
  anulada: "Anulada",
};

/** "15/12/2026" a partir de una fecha ISO, usando la fecha escrita en el texto. */
export function formatearFecha(iso: string): string {
  const p = partes(iso);
  return `${String(p.d).padStart(2, "0")}/${String(p.mes).padStart(2, "0")}/${p.a}`;
}

/** Último día incluido en la mensualidad (el día antes del fin exclusivo), para mostrar. */
export function ultimoDia(fin: string): string {
  return formatearFecha(sumarDias(fin, -1));
}
