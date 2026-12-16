/**
 * Reglas de datos colombianos: documentos de identidad (tipos de la DIAN), NIT con dígito de
 * verificación, teléfonos del plan de numeración de la CRC y nombres. Cada función devuelve el
 * mensaje para el usuario, o null si el dato sirve.
 */
import { z } from "zod";

/** Tipos de documento con su código de la DIAN, los que se usan con clientes de un parqueadero. */
export const TIPOS_DOCUMENTO = {
  CC: "Cédula de ciudadanía",
  CE: "Cédula de extranjería",
  NIT: "NIT",
  PA: "Pasaporte",
  PPT: "Permiso por protección temporal",
  TI: "Tarjeta de identidad",
} as const;
export type TipoDocumento = keyof typeof TIPOS_DOCUMENTO;

/** Nombre corto para listas estrechas. */
export const TIPOS_DOCUMENTO_CORTO: Record<TipoDocumento, string> = {
  CC: "CC (cédula)",
  CE: "CE (extranjería)",
  NIT: "NIT",
  PA: "Pasaporte",
  PPT: "PPT",
  TI: "TI (tarjeta de identidad)",
};
export const tiposDocumento = Object.keys(TIPOS_DOCUMENTO) as [TipoDocumento, ...TipoDocumento[]];

/** Largo máximo que se deja escribir en cada tipo de documento (NIT con guion y dígito). */
export const LARGO_DOCUMENTO: Record<TipoDocumento, number> = {
  CC: 10,
  CE: 10,
  NIT: 12,
  PA: 12,
  PPT: 10,
  TI: 11,
};

export function soloDigitos(texto: string): string {
  return texto.replace(/\D/g, "");
}

/** Quita puntos y espacios; los pasaportes van en mayúsculas. */
export function normalizarDocumento(texto: string): string {
  return texto.toUpperCase().replace(/[\s.,]/g, "");
}

const PESOS_NIT = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

/** Dígito de verificación de un NIT según el algoritmo de la DIAN (módulo 11). */
export function digitoVerificacion(nit: string): number {
  const d = soloDigitos(nit);
  let suma = 0;
  for (let i = 0; i < d.length; i++) suma += Number(d[d.length - 1 - i]) * PESOS_NIT[i]!;
  const r = suma % 11;
  return r > 1 ? 11 - r : r;
}

/** NIT con su dígito de verificación: 900123456-7. La base es de 6 a 10 dígitos. */
export function validarNit(texto: string): string | null {
  const m = /^(\d{6,10})-(\d)$/.exec(normalizarDocumento(texto));
  if (!m) return "Escriba el NIT con su dígito de verificación, por ejemplo 900123456-8";
  if (digitoVerificacion(m[1]!) !== Number(m[2]))
    return `El dígito de verificación no corresponde: para ${m[1]} es ${digitoVerificacion(m[1]!)}`;
  return null;
}

/** Documento según su tipo. Vacío no es error: el llamador decide si es obligatorio. */
export function validarDocumento(tipo: TipoDocumento, texto: string): string | null {
  const d = normalizarDocumento(texto);
  if (!d) return null;
  switch (tipo) {
    case "CC":
      return /^\d{5,10}$/.test(d) ? null : "La cédula tiene de 5 a 10 dígitos, sin puntos ni letras";
    case "CE":
      return /^\d{4,10}$/.test(d) ? null : "La cédula de extranjería tiene de 4 a 10 dígitos";
    case "TI":
      return /^\d{10,11}$/.test(d) ? null : "La tarjeta de identidad tiene 10 u 11 dígitos";
    case "PPT":
      return /^\d{5,10}$/.test(d) ? null : "El PPT tiene de 5 a 10 dígitos";
    case "PA":
      return /^[A-Z0-9]{5,12}$/.test(d) ? null : "El pasaporte tiene de 5 a 12 letras o números";
    case "NIT":
      return validarNit(d);
  }
}

/**
 * Identificación del parqueadero en los recibos: NIT con dígito de verificación o, si es
 * persona natural sin NIT, su cédula.
 */
export function validarNitOCedula(texto: string): string | null {
  const d = normalizarDocumento(texto);
  if (!d) return null;
  if (d.includes("-")) return validarNit(d);
  return /^\d{5,10}$/.test(d)
    ? null
    : "Escriba el NIT con su dígito de verificación (900123456-8) o la cédula, solo números";
}

/**
 * Teléfonos de Colombia: 10 dígitos. Celular empieza por 3; fijo por 60 más el indicativo del
 * departamento (por ejemplo 602 para el Cauca), según la numeración de la CRC desde 2021.
 */
/** Solo dígitos, sin el indicativo del país (+57) si viene. */
export function normalizarTelefono(texto: string): string {
  const d = soloDigitos(texto);
  return d.length === 12 && d.startsWith("57") ? d.slice(2) : d;
}

export function validarTelefono(texto: string): string | null {
  const d = normalizarTelefono(texto);
  if (!d) return null;
  if (d.length !== 10) return "El teléfono tiene 10 dígitos: celular (300…) o fijo (602…)";
  if (!/^(3|60)/.test(d)) return "El celular empieza por 3 y el fijo por 60, por ejemplo 6028201234";
  return null;
}

/** Nombres de personas: letras (con tildes y ñ), espacios, punto, apóstrofo y guion. */
export function validarNombrePersona(texto: string): string | null {
  const t = texto.trim();
  if (t.length < 3) return "Escriba el nombre completo";
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(t)) return "Use solo letras y espacios";
  return null;
}

/**
 * Nombre de un cliente, que puede ser una persona o una empresa: letras, números, espacios y
 * los signos de las razones sociales (punto, coma, &, guion, apóstrofo). Al menos dos letras.
 */
export function validarNombreCliente(texto: string): string | null {
  const t = texto.trim();
  if ((t.match(/\p{L}/gu) ?? []).length < 2) return "Escriba el nombre del cliente";
  if (!/^[\p{L}\d .,&'-]+$/u.test(t)) return "Use letras, números y los signos . , & -";
  return null;
}

/** Une una regla de arriba a un esquema de Zod. */
export function conRegla(regla: (v: string) => string | null) {
  return (v: string, ctx: z.RefinementCtx) => {
    const e = regla(v);
    if (e) ctx.addIssue({ code: "custom", message: e });
  };
}

/** Campos de texto comunes, ya normalizados. */
export const zNombreCliente = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((t) => t.replace(/\s+/g, " "))
    .superRefine(conRegla(validarNombreCliente));
export const zTelefono = z.string().transform(normalizarTelefono).superRefine(conRegla(validarTelefono));
export const zNitOCedula = z.string().transform(normalizarDocumento).superRefine(conRegla(validarNitOCedula));
export const zNombrePersona = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((t) => t.replace(/\s+/g, " "))
    .superRefine(conRegla(validarNombrePersona));
