/** Tiquete de entrada, recibo de salida y cierre de turno, listos para la impresora. */
import { formatearPesos } from "../dinero";
import { formatearFechaHora } from "../fechas";
import {
  type AnchoPapel,
  type Linea,
  columnas,
  dosColumnas,
  parrafo,
  separador,
} from "../impresion/documento";
import { type DatosParqueadero, encabezado } from "../impresion/plantillas";
import { type LineaCobro, formatearDuracion } from "./cobro";

const centro = { alineacion: "centro" } as const;

function titulo(texto: string, esCopia: boolean | undefined): Linea[] {
  const lineas: Linea[] = [{ tipo: "texto", texto, negrita: true, ...centro }];
  if (esCopia) lineas.push({ tipo: "texto", texto: "*** COPIA ***", ...centro });
  return lineas;
}

function pie(p: DatosParqueadero, ancho: AnchoPapel): Linea[] {
  return [...parrafo(p.leyenda_recibo, ancho, centro), { tipo: "avanzar", lineas: 3 }, { tipo: "corte" }];
}

export interface DatosTiquete {
  consecutivo: string;
  placa: string;
  tipo_vehiculo: string;
  entrada_en: string;
  /** Resumen de la tarifa ("$ 3.000 la primera hora..."); null si no hay tarifa. */
  tarifa: string | null;
  mensualidad: boolean;
  esCopia?: boolean;
}

export function plantillaTiquete(p: DatosParqueadero, ancho: AnchoPapel, t: DatosTiquete): Linea[] {
  const cols = columnas(ancho);
  const lineas: Linea[] = [
    ...encabezado(p, ancho),
    ...titulo("TIQUETE DE ENTRADA", t.esCopia),
    { tipo: "texto", texto: t.placa, negrita: true, tamano: 2, ...centro },
    { tipo: "texto", texto: dosColumnas("Tiquete", t.consecutivo, cols) },
    { tipo: "texto", texto: dosColumnas("Vehículo", t.tipo_vehiculo, cols) },
    { tipo: "texto", texto: dosColumnas("Entrada", formatearFechaHora(t.entrada_en), cols) },
  ];
  if (t.mensualidad) lineas.push({ tipo: "texto", texto: "Mensualidad vigente", negrita: true, ...centro });
  else if (t.tarifa) lineas.push(...parrafo(`Tarifa: ${t.tarifa}`, ancho));
  lineas.push(
    separador(cols),
    { tipo: "barras", datos: t.consecutivo, ...centro },
    ...parrafo("Presente este tiquete a la salida.", ancho, centro),
    ...pie(p, ancho),
  );
  return lineas;
}

export interface DatosRecibo {
  consecutivo_recibo: string | null;
  consecutivo: string;
  placa: string;
  tipo_vehiculo: string;
  entrada_en: string;
  salida_en: string;
  minutos: number;
  lineas: LineaCobro[];
  total: number;
  medio_pago: string | null;
  recibido: number | null;
  cajero: string | null;
  esCopia?: boolean;
}

export function plantillaRecibo(p: DatosParqueadero, ancho: AnchoPapel, r: DatosRecibo): Linea[] {
  const cols = columnas(ancho);
  const fila = (a: string, b: string): Linea => ({ tipo: "texto", texto: dosColumnas(a, b, cols) });
  const lineas: Linea[] = [
    ...encabezado(p, ancho),
    ...titulo(r.consecutivo_recibo ? `RECIBO ${r.consecutivo_recibo}` : "SALIDA SIN COBRO", r.esCopia),
    { tipo: "texto", texto: r.placa, negrita: true, tamano: 2, ...centro },
    fila("Tiquete", r.consecutivo),
    fila("Vehículo", r.tipo_vehiculo),
    fila("Entrada", formatearFechaHora(r.entrada_en)),
    fila("Salida", formatearFechaHora(r.salida_en)),
    fila("Tiempo", formatearDuracion(r.minutos)),
    separador(cols),
  ];
  // La primera línea del detalle es el tiempo, que ya se mostró arriba.
  for (const l of r.lineas.filter((l) => !l.concepto.startsWith("Tiempo:"))) {
    const valor = formatearPesos(l.valor);
    const espacio = cols - valor.length - 1;
    const partes = parrafo(l.concepto, ancho);
    // El concepto se parte en renglones y el valor va al final del último.
    const ultimo = partes.pop();
    lineas.push(...partes);
    const texto = ultimo && ultimo.tipo === "texto" ? ultimo.texto : "";
    if (texto.length <= espacio) lineas.push(fila(texto, valor));
    else lineas.push({ tipo: "texto", texto }, fila("", valor));
  }
  lineas.push(separador(cols), {
    tipo: "texto",
    texto: dosColumnas("TOTAL", formatearPesos(r.total), columnas(ancho, 2)),
    negrita: true,
    tamano: 2,
  });
  if (r.total > 0 && r.medio_pago) lineas.push(fila("Medio de pago", r.medio_pago));
  if (r.recibido != null && r.total > 0) {
    lineas.push(
      fila("Recibido", formatearPesos(r.recibido)),
      fila("Cambio", formatearPesos(r.recibido - r.total)),
    );
  }
  if (r.cajero) lineas.push(fila("Atendió", r.cajero));
  lineas.push(separador(cols), ...pie(p, ancho));
  return lineas;
}

export interface DatosCierre {
  consecutivo_cierre: string;
  cajero: string;
  abierto_en: string;
  cerrado_en: string;
  base_inicial: number;
  porMedio: { nombre: string; total: number; cantidad: number; es_efectivo?: number | boolean }[];
  total: number;
  entradas: number;
  salidas: number;
  efectivo_esperado: number;
  efectivo_contado: number;
  diferencia: number;
  /** Cierre ciego: el cajero no ve el esperado ni la diferencia; los revisa el administrador. */
  ciego?: boolean;
  /** Billetes y monedas contados, si se hizo arqueo. */
  arqueo?: Record<string, number> | null;
  /** Quien cerró, si no fue el mismo cajero (el administrador). */
  cerradoPor?: string | null;
  esCopia?: boolean;
}

export function plantillaCierre(p: DatosParqueadero, ancho: AnchoPapel, c: DatosCierre): Linea[] {
  const cols = columnas(ancho);
  const fila = (a: string, b: string, negrita = false): Linea => ({
    tipo: "texto",
    texto: dosColumnas(a, b, cols),
    negrita,
  });
  const diferencia =
    c.diferencia === 0
      ? "Cuadra"
      : c.diferencia > 0
        ? `Sobran ${formatearPesos(c.diferencia)}`
        : `Faltan ${formatearPesos(-c.diferencia)}`;
  const lineas: Linea[] = [
    ...encabezado(p, ancho),
    ...titulo(`CIERRE DE TURNO ${c.consecutivo_cierre}`, c.esCopia),
    fila("Cajero", c.cajero),
  ];
  if (c.cerradoPor && c.cerradoPor !== c.cajero) lineas.push(fila("Cerró", c.cerradoPor));
  lineas.push(
    fila("Apertura", formatearFechaHora(c.abierto_en)),
    fila("Cierre", formatearFechaHora(c.cerrado_en)),
    fila("Entradas", String(c.entradas)),
    fila("Salidas", String(c.salidas)),
    separador(cols),
  );
  if (!c.ciego) {
    lineas.push(
      { tipo: "texto", texto: "RECAUDO POR MEDIO DE PAGO", negrita: true },
      ...c.porMedio.map((m) => fila(`${m.nombre} (${m.cantidad})`, formatearPesos(m.total))),
      fila("Total recaudado", formatearPesos(c.total), true),
      separador(cols),
    );
  }
  // Lo cobrado por otros medios de pago no está en el cajón: va aparte para que nadie lo sume
  // al efectivo contado. También en el cierre ciego, porque no revela el efectivo esperado.
  const otros = c.porMedio.filter((m) => m.es_efectivo != null && !m.es_efectivo && m.total > 0);
  if (c.ciego && otros.length > 0) {
    lineas.push(
      { tipo: "texto", texto: "OTROS MEDIOS DE PAGO", negrita: true },
      ...otros.map((m) => fila(`${m.nombre} (${m.cantidad})`, formatearPesos(m.total))),
      ...parrafo("No están en el cajón: no se cuentan como efectivo.", ancho),
      separador(cols),
    );
  }
  if (c.arqueo && Object.keys(c.arqueo).length > 0) {
    lineas.push({ tipo: "texto", texto: "ARQUEO", negrita: true });
    for (const [den, cant] of Object.entries(c.arqueo).sort((a, b) => Number(b[0]) - Number(a[0])))
      lineas.push(fila(`${cant} x ${formatearPesos(Number(den))}`, formatearPesos(cant * Number(den))));
    lineas.push(separador(cols));
  }
  lineas.push(
    { tipo: "texto", texto: "EFECTIVO EN CAJA", negrita: true },
    fila("Base inicial", formatearPesos(c.base_inicial)),
  );
  if (c.ciego) {
    lineas.push(fila("Contado", formatearPesos(c.efectivo_contado), true));
    lineas.push(...parrafo("Cierre ciego: la diferencia la revisa el administrador.", ancho));
  } else {
    lineas.push(
      fila("Esperado", formatearPesos(c.efectivo_esperado)),
      fila("Contado", formatearPesos(c.efectivo_contado)),
      fila("Diferencia", diferencia, true),
    );
    if (otros.length > 0)
      lineas.push(...parrafo("Solo efectivo: los otros medios de pago no se cuentan en caja.", ancho));
  }
  lineas.push(
    { tipo: "avanzar", lineas: 2 },
    { tipo: "texto", texto: "_".repeat(Math.min(30, cols)), ...centro },
    { tipo: "texto", texto: "Firma del cajero", ...centro },
    { tipo: "avanzar", lineas: 3 },
    { tipo: "corte" },
  );
  return lineas;
}

export interface DatosReciboMensualidad {
  consecutivo_recibo: string;
  cliente: string;
  documento: string;
  placa: string;
  tipo_vehiculo: string;
  plan: string;
  desde: string;
  hasta: string;
  total: number;
  medio_pago: string;
  recibido: number | null;
  cajero: string;
  esCopia?: boolean;
}

/** Recibo de venta o renovación de una mensualidad. `desde` y `hasta` ya vienen formateados. */
export function plantillaReciboMensualidad(
  p: DatosParqueadero,
  ancho: AnchoPapel,
  r: DatosReciboMensualidad,
): Linea[] {
  const cols = columnas(ancho);
  const fila = (a: string, b: string): Linea => ({ tipo: "texto", texto: dosColumnas(a, b, cols) });
  const lineas: Linea[] = [
    ...encabezado(p, ancho),
    ...titulo(`RECIBO ${r.consecutivo_recibo}`, r.esCopia),
    { tipo: "texto", texto: "MENSUALIDAD", negrita: true, ...centro },
    ...parrafo(`Cliente: ${r.cliente}`, ancho),
  ];
  if (r.documento) lineas.push(fila("Documento", r.documento));
  lineas.push(
    { tipo: "texto", texto: r.placa, negrita: true, tamano: 2, ...centro },
    fila("Vehículo", r.tipo_vehiculo),
    ...parrafo(`Plan: ${r.plan}`, ancho),
    fila("Desde", r.desde),
    fila("Hasta", r.hasta),
    separador(cols),
    {
      tipo: "texto",
      texto: dosColumnas("TOTAL", formatearPesos(r.total), columnas(ancho, 2)),
      negrita: true,
      tamano: 2,
    },
    fila("Medio de pago", r.medio_pago),
  );
  if (r.recibido != null) {
    lineas.push(
      fila("Recibido", formatearPesos(r.recibido)),
      fila("Cambio", formatearPesos(r.recibido - r.total)),
    );
  }
  lineas.push(fila("Atendió", r.cajero), separador(cols), ...pie(p, ancho));
  return lineas;
}
