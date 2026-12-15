/** Contabilidad: periodos, gastos (del cajón y del administrador), reporte y Excel. */
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hojasContabilidad, nombreArchivo } from "@/core/contabilidad/libro";
import { diaSiguiente, diasDelRango, limites, rangoRapido, validarRango } from "@/core/contabilidad/periodos";
import { armarReporte, formatearMinutos } from "@/core/contabilidad/reporte";
import { crearLibro, escaparXml, fechaExcel, letraColumna } from "@/core/exportar/xlsx";
import { ahoraIso } from "@/core/fechas";
import type { Sesion } from "@/core/permisos";
import { type BasePrueba, baseDePrueba } from "./apoyo/base";

let bp: BasePrueba;

const admin: Sesion = { usuario_id: "admin", nombre: "Ana", usuario: "ana", rol: "admin" };
const cajero: Sesion = { usuario_id: "cajero", nombre: "Carlos", usuario: "carlos", rol: "cajero" };

vi.mock("@/data/plataforma/nativo", () => ({
  enEscritorio: () => true,
  nativo: {
    consultar: async (sql: string, params: unknown[]) => bp.consultar(sql, params),
    transaccion: async (s: { sql: string; params: unknown[] }[]) => bp.transaccion(s),
  },
}));

const { abrirTurno, cerrarTurno, obtenerTurnoAbierto, resumenTurno } =
  await import("@/data/repositorios/turnos");
const { registrarEntrada, registrarSalida, liquidar } = await import("@/data/repositorios/estadias");
const { anularGasto, guardarCategoria, listarCategorias, listarGastos, listarGastosTurno, registrarGasto } =
  await import("@/data/repositorios/gastos");
const { cierresDelPeriodo, detalleIngresos, obtenerReporte } = await import("@/data/repositorios/reportes");

const CARRO = "01a276ff-b801-71ec-8182-86d958b40bbb";
const EFECTIVO = "01a276ff-b804-7167-ab08-1343b71759ab";
const NEQUI = "01a276ff-b805-7722-8d52-0ba339d3fe74";
const SERVICIOS = "01a276ff-b80a-722b-a539-f7f87dc9718f";
const OTROS = "01a276ff-b80c-7893-a16c-c1697a0b5844";

let turnoId: string;
const hoy = () => ahoraIso().slice(0, 10);

beforeEach(async () => {
  bp = baseDePrueba();
  bp.base.exec(`
    INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
      ('admin', 'Ana', 'ana', 'x', 'admin', 'x'),
      ('cajero', 'Carlos', 'carlos', 'x', 'cajero', 'x');
    INSERT INTO tarifas (id, tipo_vehiculo_id, modalidad, valor_hora, valor_fraccion, redondeo, vigente_desde)
      VALUES ('t1', '${CARRO}', 'hora_fraccion', 3000, 700, 50, '2026-01-01T00:00:00-05:00');
  `);
  bp.sesion = cajero;
  await abrirTurno(cajero, 50_000);
  turnoId = (await obtenerTurnoAbierto("cajero"))!.id;
});

async function cobrar(placa: string, minutos: number, medio = EFECTIVO) {
  const e = await registrarEntrada(cajero, turnoId, { placa, tipo_vehiculo_id: CARRO });
  const l = await liquidar(e, new Date(Date.parse(e.entrada_en) + minutos * 60_000).toISOString());
  return registrarSalida(cajero, turnoId, e, l, { medio_pago_id: medio, recibido: null });
}

const gasto = (valor: number, descripcion = "Bolsas", medio = EFECTIVO, categoria = OTROS) => ({
  descripcion,
  valor,
  categoria_id: categoria,
  medio_pago_id: medio,
  soporte: "",
});

describe("periodos", () => {
  it("arma rangos y límites de texto", () => {
    const d = new Date(2026, 11, 15, 10, 0);
    expect(rangoRapido("hoy", d)).toEqual({ desde: "2026-12-15", hasta: "2026-12-15" });
    expect(rangoRapido("mes", d)).toEqual({ desde: "2026-12-01", hasta: "2026-12-15" });
    expect(rangoRapido("mes_anterior", d)).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(rangoRapido("semana", d)).toEqual({ desde: "2026-12-09", hasta: "2026-12-15" });
    expect(limites({ desde: "2026-12-31", hasta: "2026-12-31" })).toEqual({
      desde: "2026-12-31",
      hastaExclusivo: "2027-01-01",
    });
    expect(diasDelRango({ desde: "2026-02-27", hasta: "2026-03-01" })).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
    expect(validarRango({ desde: "2026-12-10", hasta: "2026-12-01" })).toMatch(/posterior/);
    expect(validarRango({ desde: "2026-02-30", hasta: "2026-03-01" })).toMatch(/fechas/);
    expect(formatearMinutos(95)).toBe("1 h 35 min");
  });
});

describe("gastos", () => {
  it("un gasto del cajón resta del efectivo esperado y el cierre lo acepta", async () => {
    await cobrar("ABC123", 60);
    await registrarGasto(cajero, gasto(4_000), { turnoId });
    expect((await resumenTurno(turnoId)).efectivoEsperado).toBe(50_000 + 3_000 - 4_000);
    const t = await cerrarTurno(cajero, turnoId, 49_000);
    expect(t.diferencia).toBe(0);
    expect(await listarGastosTurno(turnoId)).toHaveLength(1);
  });

  it("el cajero solo paga del cajón, en efectivo y de su turno abierto", async () => {
    await expect(registrarGasto(cajero, gasto(1_000), { fecha: hoy() })).rejects.toThrow(/permiso/i);
    await expect(registrarGasto(cajero, gasto(1_000, "x", NEQUI), { turnoId })).rejects.toThrow(/efectivo/);
    await expect(registrarGasto(cajero, gasto(0), { turnoId })).rejects.toThrow();
    // Aunque la interfaz lo dejara pasar, la base exige el rol para un gasto sin turno.
    expect(() =>
      bp.base
        .exec(`INSERT INTO gastos (id, fecha, descripcion, valor, categoria_id, medio_pago_id, usuario_id)
        VALUES ('g', 'x', 'x', 1, '${OTROS}', '${EFECTIVO}', 'cajero')`),
    ).toThrow(/administrador/);
  });

  it("el administrador registra gastos de otro día y los anula", async () => {
    bp.sesion = admin;
    await registrarGasto(admin, gasto(120_000, "Energía", NEQUI, SERVICIOS), { fecha: "2026-11-30" });
    const [g] = await listarGastos({ desde: "2026-11-30", hasta: "2026-11-30" });
    expect(g).toMatchObject({
      descripcion: "Energía",
      categoria: "Servicios",
      fecha: expect.stringMatching(/^2026-11-30T12:00/),
    });
    expect(() => bp.base.exec(`UPDATE gastos SET valor = 1 WHERE id = '${g.id}'`)).toThrow(/no se modifica/);
    await expect(anularGasto(cajero, g.id, "x")).rejects.toThrow(/permiso/i);
    await anularGasto(admin, g.id, "Duplicado");
    expect((await listarGastos({ desde: "2026-11-30", hasta: "2026-11-30" }))[0].estado).toBe("anulado");
    await expect(anularGasto(admin, g.id, "otra vez")).rejects.toThrow();
  });

  it("no se anula un gasto de un turno ya cerrado", async () => {
    await registrarGasto(cajero, gasto(2_000), { turnoId });
    const [g] = await listarGastosTurno(turnoId);
    await cerrarTurno(cajero, turnoId, 48_000);
    bp.sesion = admin;
    await expect(anularGasto(admin, g.id, "Tarde")).rejects.toThrow(/turno ya cerrado/);
  });

  it("solo se registran gastos con categorías activas", async () => {
    bp.sesion = admin;
    await guardarCategoria(admin, null, { nombre: "Publicidad", activo: false });
    const c = (await listarCategorias()).find((x) => x.nombre === "Publicidad")!;
    await expect(
      registrarGasto(admin, gasto(5_000, "Volantes", NEQUI, c.id), { fecha: hoy() }),
    ).rejects.toThrow(/no está activa/);
  });
});

describe("reporte", () => {
  it("suma ingresos y gastos del periodo y los desglosa", async () => {
    await cobrar("ABC123", 60); // 3.000 efectivo
    await cobrar("DEF456", 90, NEQUI); // 4.400 Nequi (hora y dos fracciones)
    await registrarGasto(cajero, gasto(1_000), { turnoId });
    bp.sesion = admin;
    await registrarGasto(admin, gasto(10_000, "Aseo", NEQUI, SERVICIOS), { fecha: hoy() });
    await cerrarTurno(admin, turnoId, 52_000);

    // Las salidas quedan una hora después de la entrada: pueden caer en el día siguiente.
    const rango = { desde: hoy(), hasta: diaSiguiente(diaSiguiente(hoy())) };
    const r = await obtenerReporte(admin, rango);
    expect(r.totales).toMatchObject({
      ingresos: 7_400,
      estadias: 7_400,
      mensualidades: 0,
      gastos: 11_000,
      utilidad: -3_600,
      cobros: 2,
      salidas: 2,
      cobro_promedio: 3_700,
    });
    expect(r.porMedio.map((m) => [m.nombre, m.total])).toEqual([
      ["Nequi", 4_400],
      ["Efectivo", 3_000],
    ]);
    expect(r.porCajero).toEqual([{ nombre: "Carlos", cantidad: 2, total: 7_400 }]);
    expect(r.porTipo[0]).toMatchObject({ tipo: "Carro", salidas: 2, estadias: 7_400, minutos_promedio: 75 });
    expect(r.porCategoria.map((c) => c.nombre)).toEqual(["Servicios", "Otros"]);
    expect(r.porDia).toHaveLength(3);
    await expect(obtenerReporte(cajero, rango)).rejects.toThrow(/permiso/i);

    // El libro de Excel usa exactamente las mismas cifras.
    const hojas = hojasContabilidad({
      parqueadero: "La 5ta",
      generado: "15/12/2026 10:00",
      reporte: r,
      ingresos: await detalleIngresos(admin, rango),
      gastos: await listarGastos(rango),
      cierres: await cierresDelPeriodo(admin, rango),
    });
    expect(hojas.map((h) => h.nombre)).toContain("Ingresos (detalle)");
    const detalle = hojas.find((h) => h.nombre === "Ingresos (detalle)")!;
    expect(detalle.filas).toHaveLength(2);
    expect(detalle.totales?.at(-1)).toBe(7_400);
    const cierres = hojas.find((h) => h.nombre === "Cierres de caja")!;
    expect(cierres.filas[0][7]).toBe(0);
    const libro = unzipSync(crearLibro(hojas));
    expect(Object.keys(libro)).toContain("xl/worksheets/sheet9.xml");
  });

  it("arma un día por cada fecha del rango aunque no haya movimiento", () => {
    const r = armarReporte({ desde: "2026-12-01", hasta: "2026-12-03" }, [], [], []);
    expect(r.porDia.map((d) => d.ingresos)).toEqual([0, 0, 0]);
    expect(r.totales.cobro_promedio).toBeNull();
  });
});

describe("xlsx", () => {
  it("convierte columnas, fechas y textos", () => {
    expect([letraColumna(0), letraColumna(25), letraColumna(26), letraColumna(701)]).toEqual([
      "A",
      "Z",
      "AA",
      "ZZ",
    ]);
    expect(fechaExcel("2024-01-01")).toBe(45292);
    expect(fechaExcel("2024-01-01T12:00:00-05:00")).toBe(45292.5);
    expect(escaparXml('<a & "b">\u0001')).toBe("&lt;a &amp; &quot;b&quot;&gt;");
  });

  it("escribe un libro válido, sin fórmulas y con números de verdad", () => {
    const archivos = unzipSync(
      crearLibro([
        {
          nombre: "Hoja: [1]",
          encabezado: ["Título"],
          columnas: [
            { titulo: "Texto", tipo: "texto" },
            { titulo: "Valor", tipo: "pesos" },
            { titulo: "Fecha", tipo: "fecha" },
          ],
          filas: [["=1+1", 3000, "2024-01-01"]],
          totales: ["Total", 3000, null],
        },
      ]),
    );
    expect(Object.keys(archivos).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    const hoja = strFromU8(archivos["xl/worksheets/sheet1.xml"]);
    expect(hoja).toContain('<c r="A4" t="inlineStr" s="0"><is><t xml:space="preserve">=1+1</t></is></c>');
    expect(hoja).toContain('<c r="B4" s="2"><v>3000</v></c>');
    expect(hoja).toContain('<c r="C4" s="3"><v>45292</v></c>');
    expect(hoja).toContain('<c r="B5" s="8"><v>3000</v></c>');
    expect(hoja).not.toContain("<f>");
    expect(hoja).toContain('<autoFilter ref="A3:C4"/>');
    expect(strFromU8(archivos["xl/workbook.xml"])).toContain('name="Hoja   1"');
  });

  it("nombra el archivo sin caracteres raros", () => {
    expect(nombreArchivo("Parqueadero La 5ª Popayán", { desde: "2026-12-01", hasta: "2026-12-15" })).toBe(
      "Parqueadero-La-5-Popayan-contabilidad-2026-12-01_a_2026-12-15.xlsx",
    );
  });
});
