/** Placas colombianas: se guardan en mayúsculas, sin espacios ni guiones. */

export function normalizarPlaca(texto: string): string {
  return texto.toUpperCase().replace(/[\s\-.]/g, "");
}

/** Mensaje de error, o null si la placa sirve. Acepta placas de carro, moto y códigos de bicicleta. */
export function validarPlaca(placa: string): string | null {
  if (!placa) return "Escriba la placa";
  if (!/^[A-Z0-9]+$/.test(placa)) return "Use solo letras y números";
  if (placa.length < 3 || placa.length > 8) return "La placa debe tener de 3 a 8 caracteres";
  return null;
}

export type FormaPlaca = "carro" | "moto" | null;

/** Adivina el tipo por la forma de la placa: ABC123 es de carro y ABC12D de moto. */
export function formaPlaca(placa: string): FormaPlaca {
  if (/^[A-Z]{3}\d{3}$/.test(placa)) return "carro";
  if (/^[A-Z]{3}\d{2}[A-Z]?$/.test(placa)) return "moto";
  return null;
}
