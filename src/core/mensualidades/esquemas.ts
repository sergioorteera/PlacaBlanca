/** Validaciones de planes y ventas de mensualidades. */
import { z } from "zod";
import { normalizarPlaca, validarPlaca } from "../operacion/placas";
import {
  normalizarDocumento,
  tiposDocumento,
  validarDocumento,
  zNombrePersona,
  zTelefono,
} from "../validacion/colombia";

export const esquemaPlan = z.object({
  nombre: z.string().trim().min(1, "Escriba el nombre del plan").max(40, "Máximo 40 caracteres"),
  tipo_vehiculo_id: z.string().min(1, "Elija el tipo de vehículo"),
  dias: z
    .number({ error: "Escriba los días" })
    .int("Use días enteros")
    .min(1, "Mínimo 1 día")
    .max(366, "Máximo 366 días"),
  valor: z
    .number({ error: "Escriba el valor" })
    .int("Use pesos enteros, sin decimales")
    .min(0, "No puede ser negativo")
    .max(10_000_000, "Valor demasiado alto"),
  activo: z.boolean(),
});
export type PlanForm = z.infer<typeof esquemaPlan>;

export const esquemaVenta = z
  .object({
    placa: z
      .string()
      .transform(normalizarPlaca)
      .superRefine((p, ctx) => {
        const e = validarPlaca(p);
        if (e) ctx.addIssue({ code: "custom", message: e });
      }),
    cliente_nombre: zNombrePersona(80),
    cliente_tipo_documento: z.enum(tiposDocumento),
    cliente_documento: z.string().transform(normalizarDocumento),
    cliente_telefono: zTelefono,
    plan_id: z.string().min(1, "Elija el plan"),
    medio_pago_id: z.string().min(1, "Elija el medio de pago"),
    recibido: z.number().int("Use pesos enteros").min(0).nullable(),
  })
  .superRefine((v, ctx) => {
    const e = validarDocumento(v.cliente_tipo_documento, v.cliente_documento);
    if (e) ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: e });
  });
export type VentaForm = z.input<typeof esquemaVenta>;
export type Venta = z.output<typeof esquemaVenta>;
