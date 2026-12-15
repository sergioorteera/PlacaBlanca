/**
 * Cálculo del cobro de una estadía. Función pura: recibe la entrada, la salida y la tarifa
 * y devuelve el valor con su detalle, que se guarda en la estadía y se imprime en el recibo.
 *
 * Orden de las reglas:
 *   1. Mensualidad vigente: no se cobra.
 *   2. Minutos de gracia: si la estadía no los supera, no se cobra.
 *   3. Modalidad (minuto, hora y fracción o plena), por cada bloque de 24 horas.
 *   4. Franja nocturna: los minutos dentro de la franja cuestan como máximo el valor nocturno
 *      por noche. Solo se aplica si le sale más barato al cliente.
 *   5. Tope diario: ningún bloque de 24 horas cuesta más que el tope.
 *   6. Cobro mínimo.
 *   7. Redondeo hacia arriba al múltiplo configurado (1, 50 o 100 pesos).
 */
import { formatearPesos } from "../dinero";

export interface TarifaCobro {
  modalidad: "minuto" | "hora_fraccion" | "plena";
  valor_minuto: number;
  valor_hora: number;
  minutos_fraccion: number;
  valor_fraccion: number;
  horas_plena: number;
  valor_plena: number;
  minutos_gracia: number;
  cobro_minimo: number;
  tope_dia: number | null;
  valor_nocturno: number | null;
  hora_inicio_nocturno: string | null;
  hora_fin_nocturno: string | null;
  redondeo: number;
}

export type ReglaCobro = "mensualidad" | "gracia" | "tarifa";

export interface LineaCobro {
  concepto: string;
  valor: number;
}

export interface DetalleCobro {
  version: 1;
  regla: ReglaCobro;
  minutos: number;
  lineas: LineaCobro[];
  total: number;
}

export interface DatosCobro {
  entrada: string;
  salida: string;
  /** Null si el tipo de vehículo no tiene tarifa: solo vale con mensualidad o dentro de la gracia. */
  tarifa: TarifaCobro | null;
  mensualidadVigente?: boolean;
}

export class SinTarifa extends Error {
  constructor() {
    super(
      "Este tipo de vehículo no tiene tarifa. El administrador debe crearla en Configuración, Tarifas; después podrá dar la salida.",
    );
    this.name = "SinTarifa";
  }
}

const MINUTOS_DIA = 24 * 60;

/** Minutos desde 1970 en la hora local escrita en el texto ISO (respeta su zona horaria). */
export function minutosLocales(iso: string): number {
  const m = /([+-])(\d{2}):(\d{2})$|Z$/.exec(iso);
  if (!m) throw new Error(`La fecha no tiene zona horaria: ${iso}`);
  const desfase = m[1] ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Fecha inválida: ${iso}`);
  return ms / 60_000 + desfase;
}

/** Minutos cobrables: cualquier fracción de minuto cuenta como minuto completo. */
export function minutosEntre(entrada: string, salida: string): number {
  const ms = Date.parse(salida) - Date.parse(entrada);
  if (Number.isNaN(ms)) throw new Error("Fechas inválidas");
  return Math.max(0, Math.ceil(ms / 60_000 - 1e-9));
}

/** "2 h 05 min", "45 min", "1 día 3 h 00 min". */
export function formatearDuracion(minutos: number): string {
  const dias = Math.floor(minutos / MINUTOS_DIA);
  const horas = Math.floor((minutos % MINUTOS_DIA) / 60);
  const min = minutos % 60;
  const partes: string[] = [];
  if (dias) partes.push(`${dias} ${dias === 1 ? "día" : "días"}`);
  if (dias || horas) partes.push(`${horas} h`);
  partes.push(`${dias || horas ? String(min).padStart(2, "0") : min} min`);
  return partes.join(" ");
}

/** Valor de la modalidad para una cantidad de minutos, con su explicación. */
export function valorModalidad(t: TarifaCobro, minutos: number): { valor: number; concepto: string } {
  if (minutos <= 0) return { valor: 0, concepto: "Sin tiempo" };
  switch (t.modalidad) {
    case "minuto":
      return {
        valor: minutos * t.valor_minuto,
        concepto: `${minutos} min x ${formatearPesos(t.valor_minuto)}`,
      };
    case "hora_fraccion": {
      const fracciones = Math.ceil(Math.max(0, minutos - 60) / t.minutos_fraccion);
      const valor = t.valor_hora + fracciones * t.valor_fraccion;
      const concepto =
        fracciones === 0
          ? "Primera hora"
          : `Primera hora + ${fracciones} ${fracciones === 1 ? "fracción" : "fracciones"} de ${t.minutos_fraccion} min`;
      return { valor, concepto };
    }
    case "plena": {
      const periodos = Math.ceil(minutos / (t.horas_plena * 60));
      return {
        valor: periodos * t.valor_plena,
        concepto: `${periodos} x tarifa plena de ${t.horas_plena} h`,
      };
    }
  }
}

function horaAMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Minutos de [desde, hasta) que caen en cada franja nocturna. Los valores están en minutos
 * locales; una franja que pasa la medianoche (19:00 a 07:00) se trata como una sola noche.
 */
export function minutosNocturnos(desde: number, hasta: number, inicio: string, fin: string): number[] {
  const ini = horaAMinutos(inicio);
  const fn = horaAMinutos(fin);
  const largo = fn > ini ? fn - ini : MINUTOS_DIA - ini + fn;
  const noches: number[] = [];
  const primerDia = Math.floor(desde / MINUTOS_DIA) - 1;
  const ultimoDia = Math.floor(hasta / MINUTOS_DIA);
  for (let d = primerDia; d <= ultimoDia; d++) {
    const a = d * MINUTOS_DIA + ini;
    const b = a + largo;
    const traslape = Math.min(b, hasta) - Math.max(a, desde);
    if (traslape > 1e-9) noches.push(traslape);
  }
  return noches;
}

interface Bloque {
  valor: number;
  concepto: string;
}

function valorBloque(t: TarifaCobro, desde: number, hasta: number): Bloque {
  const minutos = Math.ceil(hasta - desde - 1e-9);
  const normal = valorModalidad(t, minutos);
  let mejor: Bloque = { valor: normal.valor, concepto: normal.concepto };

  if (t.valor_nocturno != null && t.hora_inicio_nocturno && t.hora_fin_nocturno) {
    const noches = minutosNocturnos(desde, hasta, t.hora_inicio_nocturno, t.hora_fin_nocturno);
    if (noches.length > 0) {
      const minNoche = Math.min(minutos, Math.ceil(noches.reduce((s, n) => s + n, 0) - 1e-9));
      const diurnos = minutos - minNoche;
      const dia = valorModalidad(t, diurnos);
      const conNoche = dia.valor + noches.length * t.valor_nocturno;
      if (conNoche < mejor.valor) {
        const textoNoche = `${noches.length === 1 ? "Tarifa nocturna" : `${noches.length} x tarifa nocturna`}`;
        mejor = {
          valor: conNoche,
          concepto: diurnos > 0 ? `${dia.concepto} + ${textoNoche}` : textoNoche,
        };
      }
    }
  }

  if (t.tope_dia != null && mejor.valor > t.tope_dia) {
    mejor = { valor: t.tope_dia, concepto: "Tope diario" };
  }
  return mejor;
}

function redondearArriba(valor: number, multiplo: number): number {
  return multiplo > 1 ? Math.ceil(valor / multiplo) * multiplo : valor;
}

export function calcularCobro({ entrada, salida, tarifa, mensualidadVigente }: DatosCobro): DetalleCobro {
  const minutos = minutosEntre(entrada, salida);
  const tiempo: LineaCobro = { concepto: `Tiempo: ${formatearDuracion(minutos)}`, valor: 0 };

  if (mensualidadVigente) {
    return {
      version: 1,
      regla: "mensualidad",
      minutos,
      lineas: [tiempo, { concepto: "Mensualidad vigente", valor: 0 }],
      total: 0,
    };
  }
  if (!tarifa) throw new SinTarifa();
  if (minutos <= tarifa.minutos_gracia) {
    return {
      version: 1,
      regla: "gracia",
      minutos,
      lineas: [tiempo, { concepto: `Dentro de los ${tarifa.minutos_gracia} min de gracia`, valor: 0 }],
      total: 0,
    };
  }

  // Bloques de 24 horas contados desde la entrada, en hora local.
  const inicio = minutosLocales(entrada);
  const fin = inicio + minutos;
  const lineas: LineaCobro[] = [tiempo];
  const bloques: Bloque[] = [];
  for (let desde = inicio; desde < fin; desde += MINUTOS_DIA) {
    bloques.push(valorBloque(tarifa, desde, Math.min(fin, desde + MINUTOS_DIA)));
  }
  if (bloques.length === 1) {
    lineas.push({ concepto: bloques[0].concepto, valor: bloques[0].valor });
  } else {
    bloques.forEach((b, i) => lineas.push({ concepto: `Día ${i + 1}: ${b.concepto}`, valor: b.valor }));
  }

  let total = bloques.reduce((s, b) => s + b.valor, 0);
  if (total < tarifa.cobro_minimo) {
    lineas.push({ concepto: "Ajuste al cobro mínimo", valor: tarifa.cobro_minimo - total });
    total = tarifa.cobro_minimo;
  }
  const redondeado = redondearArriba(total, tarifa.redondeo);
  if (redondeado !== total) {
    lineas.push({ concepto: "Redondeo", valor: redondeado - total });
    total = redondeado;
  }

  return { version: 1, regla: "tarifa", minutos, lineas, total };
}
