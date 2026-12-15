/** El dinero siempre son pesos enteros. Nunca se usan decimales. */
export function formatearPesos(valor: number): string {
  if (!Number.isInteger(valor)) throw new Error(`El valor debe ser entero en pesos: ${valor}`);
  const signo = valor < 0 ? "-" : "";
  const miles = String(Math.abs(valor)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${signo}$ ${miles}`;
}
