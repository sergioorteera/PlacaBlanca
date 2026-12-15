/** Validaciones de gastos y categorías. */
import { z } from "zod";

export const esquemaGasto = z.object({
  descripcion: z.string().trim().min(1, "Escriba qué se pagó").max(120, "Máximo 120 caracteres"),
  valor: z
    .number({ error: "Escriba el valor" })
    .int("Use pesos enteros, sin decimales")
    .min(1, "Debe ser mayor que cero")
    .max(100_000_000, "Valor demasiado alto"),
  categoria_id: z.string().min(1, "Elija la categoría"),
  medio_pago_id: z.string().min(1, "Elija cómo se pagó"),
  soporte: z.string().trim().max(60, "Máximo 60 caracteres"),
});
export type GastoForm = z.input<typeof esquemaGasto>;

export const esquemaCategoria = z.object({
  nombre: z.string().trim().min(1, "Escriba el nombre").max(40, "Máximo 40 caracteres"),
  activo: z.boolean(),
});
export type CategoriaForm = z.infer<typeof esquemaCategoria>;
