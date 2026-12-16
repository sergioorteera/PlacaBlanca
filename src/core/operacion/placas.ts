/**
 * Placas colombianas: se guardan en mayúsculas, sin espacios ni guiones. Formatos del
 * Ministerio de Transporte:
 * - Carros (particulares y públicos): ABC123.
 * - Motos: ABC12D; las antiguas, ABC12. Motocarros: 123ABC.
 * - Remolques y semirremolques: R12345 o S12345.
 * - Cuerpo diplomático y organismos internacionales: CD1234, CC1234, OI1234, AT1234.
 * Las bicicletas y otros vehículos sin placa usan un código libre de 3 a 8 letras o números.
 */

export function normalizarPlaca(texto: string): string {
  return texto.toUpperCase().replace(/[\s\-.]/g, "");
}

/** Lo más largo que puede ser una placa o código, para limitar el campo. */
export const LARGO_PLACA = 8;

/** Mensaje de error, o null si la placa sirve. Acepta placas de carro, moto y códigos de bicicleta. */
export function validarPlaca(placa: string): string | null {
  if (!placa) return "Escriba la placa";
  if (!/^[A-Z0-9]+$/.test(placa)) return "Use solo letras y números";
  if (placa.length < 3 || placa.length > LARGO_PLACA) return "La placa debe tener de 3 a 8 caracteres";
  return null;
}

export type FormaPlaca = "carro" | "moto" | null;

const CARRO = [/^[A-Z]{3}\d{3}$/, /^[RS]\d{5}$/, /^(CD|CC|OI|AT)\d{4}$/];
const MOTO = [/^[A-Z]{3}\d{2}[A-Z]?$/, /^\d{3}[A-Z]{3}$/];

/** Adivina el tipo por la forma de la placa: ABC123 es de carro y ABC12D de moto. */
export function formaPlaca(placa: string): FormaPlaca {
  if (CARRO.some((r) => r.test(placa))) return "carro";
  if (MOTO.some((r) => r.test(placa))) return "moto";
  return null;
}

/** Clase de placa que exige un tipo de vehículo, por su nombre. Null si usa código libre. */
export function clasePorTipo(nombreTipo: string): FormaPlaca {
  const n = nombreTipo.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/moto/.test(n)) return "moto";
  if (/carro|camioneta|automovil|auto\b|campero|taxi|van|bus|camion/.test(n)) return "carro";
  return null;
}

/** Valida la placa contra el tipo de vehículo elegido: un carro no entra con placa de moto. */
export function validarPlacaParaTipo(placa: string, nombreTipo: string): string | null {
  const e = validarPlaca(placa);
  if (e) return e;
  const clase = clasePorTipo(nombreTipo);
  if (clase === "carro" && formaPlaca(placa) !== "carro")
    return "Las placas de carro son tres letras y tres números, por ejemplo ABC123";
  if (clase === "moto" && formaPlaca(placa) !== "moto")
    return "Las placas de moto son tres letras, dos números y una letra, por ejemplo ABC12D";
  return null;
}
