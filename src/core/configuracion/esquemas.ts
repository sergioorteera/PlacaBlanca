/** Validaciones de los formularios de configuración. Mensajes en español para el usuario. */
import { z } from "zod";
import { zNitOCedula, zNombrePersona, zTelefono } from "../validacion/colombia";

const texto = (campo: string, max = 120) =>
  z.string().trim().min(1, `Escriba ${campo}`).max(max, `Máximo ${max} caracteres`);

const pesos = (campo: string) =>
  z
    .number({ error: `Escriba ${campo}` })
    .int("Use pesos enteros, sin decimales")
    .min(0, "No puede ser negativo")
    .max(10_000_000, "Valor demasiado alto");

export const esquemaParqueadero = z.object({
  nombre: texto("el nombre del parqueadero", 60),
  nit: zNitOCedula,
  direccion: z.string().trim().max(120),
  telefono: zTelefono,
  leyenda_recibo: texto("la leyenda del recibo", 200),
  minutos_bloqueo: z.number().int().min(0, "Use 0 para no bloquear nunca").max(480, "Máximo 480 minutos"),
});
export type DatosParqueaderoForm = z.infer<typeof esquemaParqueadero>;

export const esquemaTipoVehiculo = z.object({
  nombre: texto("el tipo de vehículo", 30),
  cupos: z.number().int("Los cupos son un número entero").min(0).max(10_000),
  activo: z.boolean(),
});
export type TipoVehiculoForm = z.infer<typeof esquemaTipoVehiculo>;

export const esquemaMedioPago = z.object({
  nombre: texto("el medio de pago", 30),
  es_efectivo: z.boolean(),
  activo: z.boolean(),
});
export type MedioPagoForm = z.infer<typeof esquemaMedioPago>;

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use el formato HH:MM, por ejemplo 19:00");

export const esquemaTarifa = z
  .object({
    tipo_vehiculo_id: z.string().min(1, "Elija el tipo de vehículo"),
    modalidad: z.enum(["minuto", "hora_fraccion", "plena"]),
    valor_minuto: pesos("el valor por minuto"),
    valor_hora: pesos("el valor de la hora"),
    minutos_fraccion: z.number().int().min(1, "Mínimo 1 minuto").max(60, "Máximo 60 minutos"),
    valor_fraccion: pesos("el valor de la fracción"),
    horas_plena: z.union([z.literal(12), z.literal(24)]),
    valor_plena: pesos("el valor de la tarifa plena"),
    minutos_gracia: z.number().int().min(0).max(60, "Máximo 60 minutos"),
    cobro_minimo: pesos("el cobro mínimo"),
    tope_dia: pesos("el tope diario").nullable(),
    nocturna: z.boolean(),
    valor_nocturno: pesos("el valor nocturno").nullable(),
    hora_inicio_nocturno: hora.nullable(),
    hora_fin_nocturno: hora.nullable(),
    redondeo: z.union([z.literal(1), z.literal(50), z.literal(100)]),
    vigente_desde: z.string().min(1),
  })
  .superRefine((t, ctx) => {
    const exigirPositivo = (campo: keyof typeof t, mensaje: string) => {
      if (!((t[campo] as number) > 0)) ctx.addIssue({ code: "custom", path: [campo], message: mensaje });
    };
    if (t.modalidad === "minuto") exigirPositivo("valor_minuto", "Indique el valor por minuto");
    if (t.modalidad === "hora_fraccion") {
      exigirPositivo("valor_hora", "Indique el valor de la primera hora");
      exigirPositivo("valor_fraccion", "Indique el valor de cada fracción");
    }
    if (t.modalidad === "plena") exigirPositivo("valor_plena", "Indique el valor de la tarifa plena");
    if (t.nocturna) {
      if (t.valor_nocturno == null)
        ctx.addIssue({ code: "custom", path: ["valor_nocturno"], message: "Indique el valor nocturno" });
      if (!t.hora_inicio_nocturno)
        ctx.addIssue({
          code: "custom",
          path: ["hora_inicio_nocturno"],
          message: "Indique la hora de inicio",
        });
      if (!t.hora_fin_nocturno)
        ctx.addIssue({ code: "custom", path: ["hora_fin_nocturno"], message: "Indique la hora de fin" });
      if (t.hora_inicio_nocturno && t.hora_inicio_nocturno === t.hora_fin_nocturno)
        ctx.addIssue({
          code: "custom",
          path: ["hora_fin_nocturno"],
          message: "La hora de fin debe ser distinta a la de inicio",
        });
    }
    if (t.tope_dia != null && t.cobro_minimo > t.tope_dia)
      ctx.addIssue({
        code: "custom",
        path: ["tope_dia"],
        message: "El tope diario no puede ser menor que el cobro mínimo",
      });
  });
export type TarifaForm = z.infer<typeof esquemaTarifa>;

export const NOMBRE_MODALIDAD: Record<TarifaForm["modalidad"], string> = {
  minuto: "Por minuto",
  hora_fraccion: "Hora y fracción",
  plena: "Tarifa plena (12 o 24 horas)",
};

export const esquemaNuevoUsuario = z.object({
  nombre: zNombrePersona(60),
  usuario: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._]{3,30}$/, "De 3 a 30 caracteres: letras sin tilde, números, punto o guion bajo"),
  clave: z.string().min(4, "La clave debe tener al menos 4 caracteres").max(64),
  rol: z.enum(["admin", "cajero"]),
});
export type NuevoUsuarioForm = z.infer<typeof esquemaNuevoUsuario>;

/** Resume una tarifa en una línea para listas y recibos. */
export function resumenTarifa(
  t: Pick<
    TarifaForm,
    | "modalidad"
    | "valor_minuto"
    | "valor_hora"
    | "minutos_fraccion"
    | "valor_fraccion"
    | "horas_plena"
    | "valor_plena"
  >,
  formatear: (n: number) => string,
): string {
  switch (t.modalidad) {
    case "minuto":
      return `${formatear(t.valor_minuto)} por minuto`;
    case "hora_fraccion":
      return `${formatear(t.valor_hora)} la primera hora y ${formatear(t.valor_fraccion)} cada ${t.minutos_fraccion} min`;
    case "plena":
      return `${formatear(t.valor_plena)} cada ${t.horas_plena} horas`;
  }
}
