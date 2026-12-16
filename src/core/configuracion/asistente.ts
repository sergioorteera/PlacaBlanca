/**
 * Asistente de primer uso: lo mínimo para empezar a operar. Los datos del parqueadero y, por
 * cada tipo de vehículo que se recibe, sus cupos y una tarifa de hora y fracción. Todo se
 * puede cambiar después en Configuración.
 */
import { z } from "zod";
import type { TarifaForm } from "./esquemas";

const pesos = z
  .number({ error: "Escriba el valor" })
  .int("Use pesos enteros, sin decimales")
  .min(0, "No puede ser negativo")
  .max(10_000_000, "Valor demasiado alto");

/** Cupos y tarifa: solo se exigen para los tipos de vehículo que se reciben. */
const camposVehiculo = z.object({
  cupos: z.number().int("Use un número entero").min(0, "No puede ser negativo").max(10_000),
  valor_hora: pesos.min(1, "Indique el valor"),
  minutos_fraccion: z.number().int().min(1, "Mínimo 1 minuto").max(60, "Máximo 60 minutos"),
  valor_fraccion: pesos.min(1, "Indique el valor"),
});

export const esquemaVehiculoAsistente = z
  .object({
    tipo_vehiculo_id: z.string().min(1),
    nombre: z.string(),
    recibe: z.boolean(),
    cupos: z.number(),
    valor_hora: z.number(),
    minutos_fraccion: z.number(),
    valor_fraccion: z.number(),
  })
  .superRefine((v, ctx) => {
    // Un tipo que no se recibe no se guarda con cupos ni tarifa: lo que tenga escrito en sus
    // campos ocultos no debe impedir seguir.
    if (!v.recibe) return;
    const r = camposVehiculo.safeParse(v);
    if (!r.success)
      for (const i of r.error.issues) ctx.addIssue({ code: "custom", path: i.path, message: i.message });
  });
export type VehiculoAsistente = z.infer<typeof esquemaVehiculoAsistente>;

export const esquemaDatosAsistente = z.object({
  nombre: z.string().trim().min(1, "Escriba el nombre del parqueadero").max(60, "Máximo 60 caracteres"),
  nit: z.string().trim().max(20, "Máximo 20 caracteres"),
  direccion: z.string().trim().max(120, "Máximo 120 caracteres"),
  telefono: z.string().trim().max(40, "Máximo 40 caracteres"),
});

export const esquemaAsistente = esquemaDatosAsistente
  .extend({ vehiculos: z.array(esquemaVehiculoAsistente) })
  .refine((a) => a.vehiculos.some((v) => v.recibe), {
    path: ["vehiculos"],
    message: "Elija al menos un tipo de vehículo",
  });
export type DatosAsistente = z.infer<typeof esquemaAsistente>;

/** Tarifa de hora y fracción con lo demás en cero: sin gracia, sin mínimo, sin tope ni noche. */
export function tarifaDelAsistente(v: VehiculoAsistente, vigenteDesde: string): TarifaForm {
  return {
    tipo_vehiculo_id: v.tipo_vehiculo_id,
    modalidad: "hora_fraccion",
    valor_minuto: 0,
    valor_hora: v.valor_hora,
    minutos_fraccion: v.minutos_fraccion,
    valor_fraccion: v.valor_fraccion,
    horas_plena: 24,
    valor_plena: 0,
    minutos_gracia: 0,
    cobro_minimo: 0,
    tope_dia: null,
    nocturna: false,
    valor_nocturno: null,
    hora_inicio_nocturno: null,
    hora_fin_nocturno: null,
    redondeo: 50,
    vigente_desde: vigenteDesde,
  };
}

/** Valores sugeridos para Colombia; el administrador los cambia en el asistente. */
export const SUGERIDOS: Record<
  string,
  Pick<VehiculoAsistente, "valor_hora" | "minutos_fraccion" | "valor_fraccion">
> = {
  Carro: { valor_hora: 3_000, minutos_fraccion: 15, valor_fraccion: 700 },
  Moto: { valor_hora: 1_500, minutos_fraccion: 15, valor_fraccion: 400 },
  Bicicleta: { valor_hora: 1_000, minutos_fraccion: 15, valor_fraccion: 200 },
};
