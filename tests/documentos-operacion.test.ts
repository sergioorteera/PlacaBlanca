import { describe, expect, it } from "vitest";
import { calcularCobro } from "@/core/operacion/cobro";
import { plantillaCierre, plantillaRecibo, plantillaTiquete } from "@/core/operacion/documentos";
import { columnas, vistaPrevia } from "@/core/impresion/documento";

const p = {
  nombre: "Parqueadero Centro",
  nit: "900123456-7",
  direccion: "Calle 5 # 6-20, Popayán",
  telefono: "3001234567",
  leyenda_recibo: "Documento interno, no es factura",
};

const textos = (l: ReturnType<typeof plantillaTiquete>) =>
  l.flatMap((x) => (x.tipo === "texto" ? [x.texto] : []));

describe("documentos de la operación", () => {
  it("el tiquete lleva el código de barras del consecutivo y la placa", () => {
    const l = plantillaTiquete(p, 80, {
      consecutivo: "T000123",
      placa: "ABC123",
      tipo_vehiculo: "Carro",
      entrada_en: "2026-12-15T08:05:00-05:00",
      tarifa: "$ 3.000 la primera hora",
      mensualidad: false,
    });
    expect(l).toContainEqual({ tipo: "barras", datos: "T000123", alineacion: "centro" });
    expect(textos(l)).toContain("ABC123");
    expect(l.at(-1)).toEqual({ tipo: "corte" });
    expect(textos(plantillaTiquete(p, 80, { ...baseTiquete, esCopia: true }))).toContain("*** COPIA ***");
  });

  it("el recibo cabe en el papel de 58 mm y muestra total y cambio", () => {
    const d = calcularCobro({
      entrada: "2026-12-15T08:00:00-05:00",
      salida: "2026-12-17T09:20:00-05:00",
      tarifa: {
        modalidad: "hora_fraccion",
        valor_minuto: 0,
        valor_hora: 3000,
        minutos_fraccion: 15,
        valor_fraccion: 700,
        horas_plena: 24,
        valor_plena: 0,
        minutos_gracia: 0,
        cobro_minimo: 0,
        tope_dia: 20000,
        valor_nocturno: null,
        hora_inicio_nocturno: null,
        hora_fin_nocturno: null,
        redondeo: 100,
      },
    });
    const l = plantillaRecibo(p, 58, {
      consecutivo_recibo: "R000010",
      consecutivo: "T000123",
      placa: "ABC123",
      tipo_vehiculo: "Carro",
      entrada_en: "2026-12-15T08:00:00-05:00",
      salida_en: "2026-12-17T09:20:00-05:00",
      minutos: d.minutos,
      lineas: d.lineas,
      total: d.total,
      medio_pago: "Efectivo",
      recibido: 50000,
      cajero: "Carlos",
    });
    const vista = vistaPrevia(l, 58);
    for (const r of vista.split("\n")) expect(r.length).toBeLessThanOrEqual(columnas(58));
    expect(vista).toContain("RECIBO R000010");
    expect(vista).toContain("Día 1: Tope diario");
    expect(vista).toMatch(/Cambio\s+\$ 5\.600/);
    expect(d.total).toBe(44400);
  });

  it("el cierre dice cuánto falta o sobra", () => {
    const cierre = (diferencia: number) =>
      textos(
        plantillaCierre(p, 80, {
          consecutivo_cierre: "C000001",
          cajero: "Carlos",
          abierto_en: "2026-12-15T06:00:00-05:00",
          cerrado_en: "2026-12-15T14:00:00-05:00",
          base_inicial: 50000,
          porMedio: [{ nombre: "Efectivo", total: 120000, cantidad: 30 }],
          total: 120000,
          entradas: 35,
          salidas: 30,
          efectivo_esperado: 170000,
          efectivo_contado: 170000 + diferencia,
          diferencia,
        }),
      ).join("\n");
    expect(cierre(0)).toMatch(/Diferencia\s+Cuadra/);
    expect(cierre(-500)).toMatch(/Faltan \$ 500/);
    expect(cierre(1000)).toMatch(/Sobran \$ 1\.000/);
  });

  it("el cierre ciego muestra aparte lo cobrado por Nequi, sin revelar el esperado", () => {
    const texto = textos(
      plantillaCierre(p, 80, {
        consecutivo_cierre: "C000002",
        cajero: "Carlos",
        abierto_en: "2026-12-15T06:00:00-05:00",
        cerrado_en: "2026-12-15T14:00:00-05:00",
        base_inicial: 50000,
        porMedio: [
          { nombre: "Efectivo", total: 3000, cantidad: 1, es_efectivo: 1 },
          { nombre: "Nequi", total: 6000, cantidad: 2, es_efectivo: 0 },
          { nombre: "Tarjeta", total: 0, cantidad: 0, es_efectivo: 0 },
        ],
        total: 9000,
        entradas: 3,
        salidas: 3,
        efectivo_esperado: 53000,
        efectivo_contado: 53000,
        diferencia: 0,
        ciego: true,
      }),
    ).join("\n");
    expect(texto).toMatch(/OTROS MEDIOS DE PAGO/);
    expect(texto).toMatch(/No están en el cajón/);
    expect(texto).toMatch(/Nequi \(2\)\s+\$ 6\.000/);
    expect(texto).not.toMatch(/Tarjeta/);
    expect(texto).not.toMatch(/Esperado/);
  });
});

const baseTiquete = {
  consecutivo: "T000001",
  placa: "XYZ12D",
  tipo_vehiculo: "Moto",
  entrada_en: "2026-12-15T08:05:00-05:00",
  tarifa: null,
  mensualidad: true,
};
