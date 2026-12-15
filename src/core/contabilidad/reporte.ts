/**
 * Reporte de un periodo. La base entrega los totales ya agrupados por día y por dimensión
 * (pocas filas aunque el periodo sea largo) y aquí se arman los desgloses. Es una función
 * pura: la pantalla y el Excel muestran exactamente las mismas cifras.
 */
import { type Dia, type Rango, diasDelRango } from "./periodos";

export interface GrupoIngreso {
  dia: Dia;
  concepto: "estadia" | "mensualidad";
  medio_pago: string;
  tipo_vehiculo: string;
  usuario: string;
  cantidad: number;
  total: number;
}

export interface GrupoGasto {
  dia: Dia;
  categoria: string;
  cantidad: number;
  total: number;
}

export interface GrupoSalidas {
  dia: Dia;
  tipo_vehiculo: string;
  salidas: number;
  minutos: number;
}

export interface Desglose {
  nombre: string;
  cantidad: number;
  total: number;
}

export interface FilaDia {
  dia: Dia;
  salidas: number;
  estadias: number;
  mensualidades: number;
  ingresos: number;
  gastos: number;
  neto: number;
}

export interface FilaTipo {
  tipo: string;
  salidas: number;
  estadias: number;
  mensualidades_vendidas: number;
  mensualidades: number;
  total: number;
  minutos_promedio: number | null;
}

export interface Reporte {
  rango: Rango;
  totales: {
    ingresos: number;
    estadias: number;
    mensualidades: number;
    gastos: number;
    utilidad: number;
    cobros: number;
    mensualidades_vendidas: number;
    salidas: number;
    cobro_promedio: number | null;
  };
  porDia: FilaDia[];
  porMedio: Desglose[];
  porTipo: FilaTipo[];
  porCajero: Desglose[];
  porCategoria: Desglose[];
}

function agrupar<T>(
  filas: T[],
  clave: (f: T) => string,
  cantidad: (f: T) => number,
  total: (f: T) => number,
) {
  const m = new Map<string, Desglose>();
  for (const f of filas) {
    const k = clave(f);
    const d = m.get(k) ?? { nombre: k, cantidad: 0, total: 0 };
    d.cantidad += cantidad(f);
    d.total += total(f);
    m.set(k, d);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
}

const suma = <T>(filas: T[], f: (x: T) => number) => filas.reduce((s, x) => s + f(x), 0);

export function armarReporte(
  rango: Rango,
  ingresos: GrupoIngreso[],
  gastos: GrupoGasto[],
  salidas: GrupoSalidas[],
): Reporte {
  const estadias = ingresos.filter((i) => i.concepto === "estadia");
  const mensualidades = ingresos.filter((i) => i.concepto === "mensualidad");
  const totalEstadias = suma(estadias, (i) => i.total);
  const totalMensualidades = suma(mensualidades, (i) => i.total);
  const totalGastos = suma(gastos, (g) => g.total);
  const cobros = suma(estadias, (i) => i.cantidad);

  const porDia = diasDelRango(rango).map((dia): FilaDia => {
    const e = suma(
      estadias.filter((i) => i.dia === dia),
      (i) => i.total,
    );
    const m = suma(
      mensualidades.filter((i) => i.dia === dia),
      (i) => i.total,
    );
    const g = suma(
      gastos.filter((x) => x.dia === dia),
      (x) => x.total,
    );
    return {
      dia,
      salidas: suma(
        salidas.filter((s) => s.dia === dia),
        (s) => s.salidas,
      ),
      estadias: e,
      mensualidades: m,
      ingresos: e + m,
      gastos: g,
      neto: e + m - g,
    };
  });

  const tipos = new Set([...ingresos.map((i) => i.tipo_vehiculo), ...salidas.map((s) => s.tipo_vehiculo)]);
  const porTipo = [...tipos]
    .map((tipo): FilaTipo => {
      const s = salidas.filter((x) => x.tipo_vehiculo === tipo);
      const nSalidas = suma(s, (x) => x.salidas);
      const minutos = suma(s, (x) => x.minutos);
      const e = suma(
        estadias.filter((i) => i.tipo_vehiculo === tipo),
        (i) => i.total,
      );
      const ms = mensualidades.filter((i) => i.tipo_vehiculo === tipo);
      const m = suma(ms, (i) => i.total);
      return {
        tipo,
        salidas: nSalidas,
        estadias: e,
        mensualidades_vendidas: suma(ms, (i) => i.cantidad),
        mensualidades: m,
        total: e + m,
        minutos_promedio: nSalidas > 0 ? Math.round(minutos / nSalidas) : null,
      };
    })
    .sort((a, b) => b.total - a.total || a.tipo.localeCompare(b.tipo));

  return {
    rango,
    totales: {
      ingresos: totalEstadias + totalMensualidades,
      estadias: totalEstadias,
      mensualidades: totalMensualidades,
      gastos: totalGastos,
      utilidad: totalEstadias + totalMensualidades - totalGastos,
      cobros,
      mensualidades_vendidas: suma(mensualidades, (i) => i.cantidad),
      salidas: suma(salidas, (s) => s.salidas),
      cobro_promedio: cobros > 0 ? Math.round(totalEstadias / cobros) : null,
    },
    porDia,
    porMedio: agrupar(
      ingresos,
      (i) => i.medio_pago,
      (i) => i.cantidad,
      (i) => i.total,
    ),
    porTipo,
    porCajero: agrupar(
      ingresos,
      (i) => i.usuario,
      (i) => i.cantidad,
      (i) => i.total,
    ),
    porCategoria: agrupar(
      gastos,
      (g) => g.categoria,
      (g) => g.cantidad,
      (g) => g.total,
    ),
  };
}

/** "95" -> "1 h 35 min". */
export function formatearMinutos(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
