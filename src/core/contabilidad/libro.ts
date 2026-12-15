/** Arma las hojas del Excel de contabilidad a partir del reporte y del detalle del periodo. */
import type { Hoja } from "../exportar/xlsx";
import { describirRango } from "./periodos";
import type { Reporte } from "./reporte";

export interface DetalleIngresoLibro {
  fecha: string;
  consecutivo_recibo: string;
  concepto: "estadia" | "mensualidad";
  placa: string;
  tipo_vehiculo: string;
  tiquete: string | null;
  entrada_en: string | null;
  salida_en: string | null;
  minutos: number | null;
  medio_pago: string;
  usuario: string;
  valor: number;
}

export interface GastoLibro {
  fecha: string;
  descripcion: string;
  categoria: string;
  medio_pago: string;
  soporte: string | null;
  usuario: string;
  valor: number;
  estado: "valido" | "anulado";
  turno_id: string | null;
}

export interface CierreLibro {
  consecutivo_cierre: string | null;
  cajero: string;
  abierto_en: string;
  cerrado_en: string | null;
  base_inicial: number;
  efectivo_esperado: number | null;
  efectivo_contado: number | null;
  diferencia: number | null;
}

export interface DatosLibro {
  parqueadero: string;
  generado: string;
  reporte: Reporte;
  ingresos: DetalleIngresoLibro[];
  gastos: GastoLibro[];
  cierres: CierreLibro[];
}

const CONCEPTO = { estadia: "Estadía", mensualidad: "Mensualidad" } as const;

export function nombreArchivo(parqueadero: string, r: Reporte["rango"]): string {
  const limpio = parqueadero
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const rango = r.desde === r.hasta ? r.desde : `${r.desde}_a_${r.hasta}`;
  return `${limpio || "PlacaBlanca"}-contabilidad-${rango}.xlsx`;
}

export function hojasContabilidad(d: DatosLibro): Hoja[] {
  const r = d.reporte;
  const t = r.totales;
  const encabezado = (titulo: string) => [
    `${d.parqueadero}: ${titulo}`,
    `Periodo: ${describirRango(r.rango)}`,
    `Generado el ${d.generado}`,
  ];
  const sumar = <T>(filas: T[], f: (x: T) => number | null) => filas.reduce((s, x) => s + (f(x) ?? 0), 0);
  const gastosValidos = d.gastos.filter((g) => g.estado === "valido");

  return [
    {
      nombre: "Resumen",
      encabezado: encabezado("Resumen contable"),
      columnas: [
        { titulo: "Concepto", tipo: "texto", ancho: 34 },
        { titulo: "Cantidad", tipo: "entero" },
        { titulo: "Valor", tipo: "pesos", ancho: 16 },
      ],
      filas: [
        ["Ingresos por estadías", t.cobros, t.estadias],
        ["Ingresos por mensualidades", t.mensualidades_vendidas, t.mensualidades],
        ["Total ingresos", null, t.ingresos],
        ["Gastos", sumar(r.porCategoria, (c) => c.cantidad), t.gastos],
        ["Utilidad", null, t.utilidad],
        ["Vehículos que salieron", t.salidas, null],
        ["Cobro promedio por estadía", null, t.cobro_promedio],
      ],
    },
    {
      nombre: "Por día",
      encabezado: encabezado("Ingresos y gastos por día"),
      columnas: [
        { titulo: "Fecha", tipo: "fecha" },
        { titulo: "Salidas", tipo: "entero" },
        { titulo: "Estadías", tipo: "pesos", ancho: 14 },
        { titulo: "Mensualidades", tipo: "pesos", ancho: 15 },
        { titulo: "Ingresos", tipo: "pesos", ancho: 14 },
        { titulo: "Gastos", tipo: "pesos", ancho: 14 },
        { titulo: "Neto", tipo: "pesos", ancho: 14 },
      ],
      filas: r.porDia.map((x) => [
        x.dia,
        x.salidas,
        x.estadias,
        x.mensualidades,
        x.ingresos,
        x.gastos,
        x.neto,
      ]),
      totales: ["Total", t.salidas, t.estadias, t.mensualidades, t.ingresos, t.gastos, t.utilidad],
    },
    {
      nombre: "Por medio de pago",
      encabezado: encabezado("Ingresos por medio de pago"),
      columnas: [
        { titulo: "Medio de pago", tipo: "texto", ancho: 20 },
        { titulo: "Pagos", tipo: "entero" },
        { titulo: "Total", tipo: "pesos", ancho: 16 },
      ],
      filas: r.porMedio.map((x) => [x.nombre, x.cantidad, x.total]),
      totales: ["Total", sumar(r.porMedio, (x) => x.cantidad), t.ingresos],
    },
    {
      nombre: "Por tipo de vehículo",
      encabezado: encabezado("Ingresos por tipo de vehículo"),
      columnas: [
        { titulo: "Tipo", tipo: "texto", ancho: 16 },
        { titulo: "Salidas", tipo: "entero" },
        { titulo: "Estadías", tipo: "pesos", ancho: 14 },
        { titulo: "Mensualidades vendidas", tipo: "entero", ancho: 22 },
        { titulo: "Mensualidades", tipo: "pesos", ancho: 15 },
        { titulo: "Total", tipo: "pesos", ancho: 14 },
        { titulo: "Minutos promedio", tipo: "entero", ancho: 17 },
      ],
      filas: r.porTipo.map((x) => [
        x.tipo,
        x.salidas,
        x.estadias,
        x.mensualidades_vendidas,
        x.mensualidades,
        x.total,
        x.minutos_promedio,
      ]),
      totales: ["Total", t.salidas, t.estadias, t.mensualidades_vendidas, t.mensualidades, t.ingresos, null],
    },
    {
      nombre: "Por cajero",
      encabezado: encabezado("Ingresos por cajero"),
      columnas: [
        { titulo: "Cajero", tipo: "texto", ancho: 24 },
        { titulo: "Pagos", tipo: "entero" },
        { titulo: "Total", tipo: "pesos", ancho: 16 },
      ],
      filas: r.porCajero.map((x) => [x.nombre, x.cantidad, x.total]),
      totales: ["Total", sumar(r.porCajero, (x) => x.cantidad), t.ingresos],
    },
    {
      nombre: "Gastos",
      encabezado: encabezado("Gastos"),
      columnas: [
        { titulo: "Fecha", tipo: "fecha_hora" },
        { titulo: "Descripción", tipo: "texto", ancho: 36 },
        { titulo: "Categoría", tipo: "texto", ancho: 16 },
        { titulo: "Pagado con", tipo: "texto", ancho: 14 },
        { titulo: "Del cajón", tipo: "texto", ancho: 10 },
        { titulo: "Soporte", tipo: "texto", ancho: 16 },
        { titulo: "Registró", tipo: "texto", ancho: 20 },
        { titulo: "Valor", tipo: "pesos", ancho: 14 },
      ],
      filas: gastosValidos.map((g) => [
        g.fecha,
        g.descripcion,
        g.categoria,
        g.medio_pago,
        g.turno_id ? "Sí" : "No",
        g.soporte,
        g.usuario,
        g.valor,
      ]),
      totales: ["Total", null, null, null, null, null, null, t.gastos],
    },
    {
      nombre: "Gastos por categoría",
      encabezado: encabezado("Gastos por categoría"),
      columnas: [
        { titulo: "Categoría", tipo: "texto", ancho: 20 },
        { titulo: "Gastos", tipo: "entero" },
        { titulo: "Total", tipo: "pesos", ancho: 16 },
      ],
      filas: r.porCategoria.map((x) => [x.nombre, x.cantidad, x.total]),
      totales: ["Total", sumar(r.porCategoria, (x) => x.cantidad), t.gastos],
    },
    {
      nombre: "Ingresos (detalle)",
      encabezado: encabezado("Detalle de ingresos"),
      columnas: [
        { titulo: "Fecha", tipo: "fecha_hora" },
        { titulo: "Recibo", tipo: "texto", ancho: 10 },
        { titulo: "Concepto", tipo: "texto", ancho: 13 },
        { titulo: "Placa", tipo: "texto", ancho: 10 },
        { titulo: "Tipo", tipo: "texto", ancho: 12 },
        { titulo: "Tiquete", tipo: "texto", ancho: 10 },
        { titulo: "Entrada", tipo: "fecha_hora" },
        { titulo: "Salida", tipo: "fecha_hora" },
        { titulo: "Minutos", tipo: "entero", ancho: 10 },
        { titulo: "Medio de pago", tipo: "texto", ancho: 15 },
        { titulo: "Cajero", tipo: "texto", ancho: 20 },
        { titulo: "Valor", tipo: "pesos", ancho: 14 },
      ],
      filas: d.ingresos.map((i) => [
        i.fecha,
        i.consecutivo_recibo,
        CONCEPTO[i.concepto],
        i.placa,
        i.tipo_vehiculo,
        i.tiquete,
        i.entrada_en,
        i.salida_en,
        i.minutos,
        i.medio_pago,
        i.usuario,
        i.valor,
      ]),
      totales: ["Total", null, null, null, null, null, null, null, null, null, null, t.ingresos],
    },
    {
      nombre: "Cierres de caja",
      encabezado: encabezado("Cierres de caja"),
      columnas: [
        { titulo: "Cierre", tipo: "texto", ancho: 10 },
        { titulo: "Cajero", tipo: "texto", ancho: 20 },
        { titulo: "Apertura", tipo: "fecha_hora" },
        { titulo: "Cierre", tipo: "fecha_hora" },
        { titulo: "Base", tipo: "pesos", ancho: 13 },
        { titulo: "Esperado", tipo: "pesos", ancho: 13 },
        { titulo: "Contado", tipo: "pesos", ancho: 13 },
        { titulo: "Diferencia", tipo: "pesos", ancho: 13 },
      ],
      filas: d.cierres.map((c) => [
        c.consecutivo_cierre,
        c.cajero,
        c.abierto_en,
        c.cerrado_en,
        c.base_inicial,
        c.efectivo_esperado,
        c.efectivo_contado,
        c.diferencia,
      ]),
      totales: ["Total", null, null, null, null, null, null, sumar(d.cierres, (c) => c.diferencia)],
    },
  ];
}
