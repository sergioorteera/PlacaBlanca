/** Arqueo: conteo de billetes y monedas del cajón al cerrar el turno. */

/** Denominaciones en circulación en Colombia, de mayor a menor. */
export const DENOMINACIONES = [
  100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500, 200, 100, 50,
] as const;

export type Conteo = Partial<Record<string, number>>;

/** Cantidades válidas: enteros no negativos y solo denominaciones conocidas. */
export function validarConteo(conteo: Conteo): string | null {
  for (const [den, cant] of Object.entries(conteo)) {
    if (!DENOMINACIONES.includes(Number(den) as (typeof DENOMINACIONES)[number]))
      return `Denominación desconocida: ${den}`;
    if (cant != null && (!Number.isInteger(cant) || cant < 0))
      return "Las cantidades deben ser enteros sin signo";
  }
  return null;
}

export function totalConteo(conteo: Conteo): number {
  return Object.entries(conteo).reduce((s, [den, cant]) => s + Number(den) * (cant ?? 0), 0);
}

/** Solo las denominaciones con cantidad, para guardar el arqueo compacto. */
export function conteoCompacto(conteo: Conteo): Record<string, number> {
  return Object.fromEntries(Object.entries(conteo).filter(([, c]) => (c ?? 0) > 0)) as Record<string, number>;
}
