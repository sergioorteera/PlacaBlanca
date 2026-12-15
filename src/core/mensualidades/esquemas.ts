/** Validaciones de planes y ventas de mensualidades. */
import { z } from "zod";
import { normalizarPlaca, validarPlaca } from "../operacion/placas";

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

export const esquemaVenta = z.object({
  placa: z
    .string()
    .transform(normalizarPlaca)
    .superRefine((p, ctx) => {
      const e = validarPlaca(p);
      if (e) ctx.addIssue({ code: "custom", message: e });
    }),
  cliente_nombre: z.string().trim().min(1, "Escriba el nombre del cliente").max(80, "Máximo 80 caracteres"),
  cliente_documento: z.string().trim().max(20, "Máximo 20 caracteres"),
  cliente_telefono: z.string().trim().max(30, "Máximo 30 caracteres"),
  plan_id: z.string().min(1, "Elija el plan"),
  medio_pago_id: z.string().min(1, "Elija el medio de pago"),
  recibido: z.number().int("Use pesos enteros").min(0).nullable(),
});
export type VentaForm = z.input<typeof esquemaVenta>;
export type Venta = z.output<typeof esquemaVenta>;
