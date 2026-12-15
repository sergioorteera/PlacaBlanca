import { formatearPesos } from "../dinero";
import { formatearFechaHora } from "../fechas";
import { type AnchoPapel, type Linea, columnas, dosColumnas, separador } from "./documento";

export interface DatosParqueadero {
  nombre: string;
  nit: string;
  direccion: string;
  telefono: string;
  leyenda_recibo: string;
}

/** Encabezado común a tiquetes, recibos y cierres. */
export function encabezado(p: DatosParqueadero, ancho: AnchoPapel): Linea[] {
  const lineas: Linea[] = [
    { tipo: "texto", texto: p.nombre, negrita: true, tamano: 2, alineacion: "centro" },
  ];
  if (p.nit) lineas.push({ tipo: "texto", texto: `NIT ${p.nit}`, alineacion: "centro" });
  if (p.direccion) lineas.push({ tipo: "texto", texto: p.direccion, alineacion: "centro" });
  if (p.telefono) lineas.push({ tipo: "texto", texto: `Tel. ${p.telefono}`, alineacion: "centro" });
  lineas.push(separador(columnas(ancho)));
  return lineas;
}

/**
 * Hoja de prueba para que el instalador verifique en sitio: ancho de papel, tildes y eñes,
 * negrita, tamaño doble, código de barras, QR y corte.
 */
export function plantillaPrueba(p: DatosParqueadero, ancho: AnchoPapel, fechaIso: string): Linea[] {
  const cols = columnas(ancho);
  const regla = Array.from({ length: cols }, (_, i) => String((i + 1) % 10)).join("");
  return [
    ...encabezado(p, ancho),
    { tipo: "texto", texto: "PRUEBA DE IMPRESIÓN", negrita: true, alineacion: "centro" },
    { tipo: "texto", texto: formatearFechaHora(fechaIso), alineacion: "centro" },
    separador(cols),
    { tipo: "texto", texto: `Ancho: ${ancho} mm, ${cols} columnas` },
    { tipo: "texto", texto: regla },
    { tipo: "texto", texto: "Tildes: áéíóú ÁÉÍÓÚ ü" },
    { tipo: "texto", texto: "Eñes: ñ Ñ  ¿Signos? ¡Sí!" },
    { tipo: "texto", texto: "Texto en negrita", negrita: true },
    { tipo: "texto", texto: "ABC123", negrita: true, tamano: 2, alineacion: "centro" },
    { tipo: "texto", texto: dosColumnas("Valor de ejemplo", formatearPesos(12500), cols) },
    separador(cols),
    { tipo: "barras", datos: "T000001", alineacion: "centro" },
    { tipo: "qr", datos: "PLACABLANCA-PRUEBA", alineacion: "centro" },
    { tipo: "texto", texto: p.leyenda_recibo, alineacion: "centro" },
    { tipo: "avanzar", lineas: 3 },
    { tipo: "corte" },
  ];
}
