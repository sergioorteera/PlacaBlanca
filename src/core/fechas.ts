/**
 * Fechas en texto ISO 8601 con la zona del equipo, por ejemplo 2026-12-15T14:30:00-05:00.
 * Así se guardan en la base y pasan directo a timestamptz si algún día se usa PostgreSQL.
 */
export function aIsoConZona(fecha: Date): string {
  const dos = (n: number) => String(Math.abs(n)).padStart(2, "0");
  const desfase = -fecha.getTimezoneOffset();
  const signo = desfase >= 0 ? "+" : "-";
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}` +
    `T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}` +
    `${signo}${dos(Math.trunc(desfase / 60))}:${dos(desfase % 60)}`
  );
}

export function ahoraIso(): string {
  return aIsoConZona(new Date());
}

/** "2026-12-15T14:05:00-05:00" -> "15/12/2026 14:05", usando la hora local escrita en el texto. */
export function formatearFechaHora(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) throw new Error(`Fecha inválida: ${iso}`);
  const [, a, mes, d, h, min] = m;
  return `${d}/${mes}/${a} ${h}:${min}`;
}
