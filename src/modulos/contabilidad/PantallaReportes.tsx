/** Reporte del periodo: ingresos, gastos y utilidad con sus desgloses, y exportación a Excel. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { type Rango, describirRango, formatearDia, rangoRapido } from "@/core/contabilidad/periodos";
import { type Desglose, formatearMinutos } from "@/core/contabilidad/reporte";
import { formatearPesos } from "@/core/dinero";
import { nativo } from "@/data/plataforma/nativo";
import { useSesion } from "@/modulos/acceso/sesion";
import { Aviso, Boton, Celda, Encabezado, Guia, Tabla, Tarjeta, mensajeError } from "@/ui/componentes";
import { useReporte } from "./consultas";
import { exportarContabilidad } from "./exportar";
import { SelectorRango } from "./SelectorRango";

function Cifra({ titulo, valor, tono }: { titulo: string; valor: string; tono?: "verde" | "rojo" }) {
  const color = tono === "verde" ? "text-green-800" : tono === "rojo" ? "text-red-700" : "text-slate-900";
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-sm text-slate-500">{titulo}</div>
      <div className={`mt-1 text-2xl font-bold whitespace-nowrap ${color}`}>{valor}</div>
    </div>
  );
}

function TablaDesglose({ columnas, filas, vacio }: { columnas: string[]; filas: Desglose[]; vacio: string }) {
  const total = filas.reduce((s, f) => s + f.total, 0);
  return (
    <Tabla columnas={columnas}>
      {filas.map((f) => (
        <tr key={f.nombre}>
          <Celda>{f.nombre}</Celda>
          <Celda className="text-right">{f.cantidad}</Celda>
          <Celda className="text-right whitespace-nowrap">{formatearPesos(f.total)}</Celda>
          <Celda className="text-right text-slate-500">
            {total > 0 ? `${Math.round((f.total / total) * 100)} %` : "—"}
          </Celda>
        </tr>
      ))}
      {filas.length === 0 && (
        <tr>
          <Celda className="text-slate-500">{vacio}</Celda>
        </tr>
      )}
    </Tabla>
  );
}

export function PantallaReportes() {
  const sesion = useSesion();
  const [rango, setRango] = useState<Rango>(() => rangoRapido("mes"));
  const reporte = useReporte(rango);
  const r = reporte.data;

  const exportar = useMutation({ mutationFn: () => exportarContabilidad(sesion, rango) });
  const abrir = useMutation({ mutationFn: (ruta: string) => nativo.abrirExportacion(ruta) });

  return (
    <div className="mx-auto max-w-6xl">
      <Encabezado titulo="Reportes" descripcion={`Ingresos, gastos y utilidad del ${describirRango(rango)}.`}>
        <Boton
          type="button"
          onClick={() => {
            abrir.reset();
            exportar.mutate();
          }}
          disabled={exportar.isPending || !r}
        >
          {exportar.isPending ? "Exportando…" : "Exportar a Excel"}
        </Boton>
      </Encabezado>
      <Guia>
        Elija el periodo con los botones o con las fechas. Los ingresos son lo cobrado en salidas y
        mensualidades; la utilidad es ingresos menos gastos. Lo anulado no se cuenta. Exportar a Excel guarda
        el detalle para su contador.
      </Guia>
      <SelectorRango
        rango={rango}
        onCambio={(n) => {
          exportar.reset();
          setRango(n);
        }}
      />
      {exportar.data && (
        <Aviso tipo="exito">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Excel guardado en <span className="font-mono break-all">{exportar.data}</span>
            </span>
            <Boton type="button" variante="secundario" onClick={() => abrir.mutate(exportar.data)}>
              Abrir
            </Boton>
          </div>
        </Aviso>
      )}
      {(reporte.error ?? exportar.error ?? abrir.error) && (
        <Aviso tipo="error">{mensajeError(reporte.error ?? exportar.error ?? abrir.error)}</Aviso>
      )}

      {r && (
        <>
          <div className="mt-2 mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Cifra titulo="Ingresos" valor={formatearPesos(r.totales.ingresos)} />
            <Cifra titulo="Gastos" valor={formatearPesos(r.totales.gastos)} />
            <Cifra
              titulo="Utilidad"
              valor={formatearPesos(r.totales.utilidad)}
              tono={r.totales.utilidad < 0 ? "rojo" : "verde"}
            />
            <Cifra titulo="Vehículos que salieron" valor={String(r.totales.salidas)} />
            <Cifra
              titulo="Mensualidades vendidas"
              valor={`${r.totales.mensualidades_vendidas} · ${formatearPesos(r.totales.mensualidades)}`}
            />
            <Cifra
              titulo="Cobro promedio por estadía"
              valor={r.totales.cobro_promedio != null ? formatearPesos(r.totales.cobro_promedio) : "—"}
            />
          </div>

          {r.porDia.length > 1 && (
            <section className="mb-6">
              <h2 className="mb-3 text-lg font-semibold">Por día</h2>
              <Tabla
                columnas={["Fecha", "Salidas", "Estadías", "Mensualidades", "Ingresos", "Gastos", "Neto"]}
              >
                {r.porDia.map((d) => (
                  <tr key={d.dia}>
                    <Celda>{formatearDia(d.dia)}</Celda>
                    <Celda className="text-right">{d.salidas}</Celda>
                    <Celda className="text-right whitespace-nowrap">{formatearPesos(d.estadias)}</Celda>
                    <Celda className="text-right whitespace-nowrap">{formatearPesos(d.mensualidades)}</Celda>
                    <Celda className="text-right whitespace-nowrap">{formatearPesos(d.ingresos)}</Celda>
                    <Celda className="text-right whitespace-nowrap">{formatearPesos(d.gastos)}</Celda>
                    <Celda
                      className={`text-right font-medium whitespace-nowrap ${d.neto < 0 ? "text-red-700" : ""}`}
                    >
                      {formatearPesos(d.neto)}
                    </Celda>
                  </tr>
                ))}
              </Tabla>
            </section>
          )}

          <section className="mb-6">
            <h2 className="mb-3 text-lg font-semibold">Por tipo de vehículo</h2>
            <Tabla columnas={["Tipo", "Salidas", "Tiempo promedio", "Estadías", "Mensualidades", "Total"]}>
              {r.porTipo.map((t) => (
                <tr key={t.tipo}>
                  <Celda>{t.tipo}</Celda>
                  <Celda className="text-right">{t.salidas}</Celda>
                  <Celda className="text-right whitespace-nowrap">
                    {t.minutos_promedio != null ? formatearMinutos(t.minutos_promedio) : "—"}
                  </Celda>
                  <Celda className="text-right whitespace-nowrap">{formatearPesos(t.estadias)}</Celda>
                  <Celda className="text-right whitespace-nowrap">
                    {t.mensualidades_vendidas > 0
                      ? `${t.mensualidades_vendidas} · ${formatearPesos(t.mensualidades)}`
                      : "—"}
                  </Celda>
                  <Celda className="text-right font-medium whitespace-nowrap">
                    {formatearPesos(t.total)}
                  </Celda>
                </tr>
              ))}
              {r.porTipo.length === 0 && (
                <tr>
                  <Celda className="text-slate-500">Sin movimiento en el periodo.</Celda>
                </tr>
              )}
            </Tabla>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Tarjeta titulo="Por medio de pago">
              <TablaDesglose
                columnas={["Medio", "Pagos", "Total", "%"]}
                filas={r.porMedio}
                vacio="Sin ingresos."
              />
            </Tarjeta>
            <Tarjeta titulo="Por cajero">
              <TablaDesglose
                columnas={["Cajero", "Pagos", "Total", "%"]}
                filas={r.porCajero}
                vacio="Sin ingresos."
              />
            </Tarjeta>
          </div>
          <Tarjeta titulo="Gastos por categoría">
            <TablaDesglose
              columnas={["Categoría", "Gastos", "Total", "%"]}
              filas={r.porCategoria}
              vacio="Sin gastos en el periodo."
            />
          </Tarjeta>
        </>
      )}
    </div>
  );
}
