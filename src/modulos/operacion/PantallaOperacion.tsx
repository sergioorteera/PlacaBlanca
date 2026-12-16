import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { formatearDuracion } from "@/core/operacion/cobro";
import type { Estadia } from "@/data/repositorios/estadias";
import { useSesion } from "@/modulos/acceso/sesion";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  Aviso,
  Boton,
  Celda,
  Encabezado,
  Entrada,
  FilaVacia,
  Guia,
  Placa,
  Tabla,
  mensajeError,
} from "@/ui/componentes";
import { AbrirTurno } from "./AbrirTurno";
import { escucharFoco } from "./foco";
import { useAhora, useTurnoAbierto, useVehiculosDentro } from "./consultas";
import { lineasTiquete, useDocumentos } from "./documentos";
import { PanelEntrada } from "./PanelEntrada";
import { type EnSalida, PanelSalida, prepararSalida } from "./PanelSalida";
import { VistaDocumento } from "./VistaDocumento";

const formatoHora = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const formatoDia = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });

/** La hora de entrada; si no fue hoy, también el día ("ayer" o la fecha corta). */
function horaDeEntrada(iso: string, ahora: number) {
  const d = new Date(iso);
  const hoy = new Date(ahora);
  const ayer = new Date(ahora - 86_400_000);
  if (hoy.toDateString() === d.toDateString()) return formatoHora.format(d);
  const dia = ayer.toDateString() === d.toDateString() ? "ayer" : formatoDia.format(d);
  return `${dia}, ${formatoHora.format(d)}`;
}

export function PantallaOperacion() {
  const sesion = useSesion();
  const turno = useTurnoAbierto();
  const parqueadero = useParqueadero();
  const dentro = useVehiculosDentro();
  const documentos = useDocumentos(sesion);
  const ahora = useAhora();
  const refEntrada = useRef<HTMLInputElement>(null);
  const refSalida = useRef<HTMLInputElement>(null);
  const [enSalida, setEnSalida] = useState<EnSalida | null>(null);
  const [filtro, setFiltro] = useState("");

  // F2 y F4 los atiende el marco en toda la aplicación; aquí se enfoca el campo pedido.
  const conTurno = !!turno.data;
  useEffect(() => {
    if (!conTurno) return;
    return escucharFoco((c) => (c === "entrada" ? refEntrada : refSalida).current?.focus());
  }, [conTurno]);

  const darSalida = useMutation({
    mutationFn: (e: Estadia) => prepararSalida(e),
    onSuccess: (s) => setEnSalida(s),
  });
  const reimprimir = useMutation({
    mutationFn: async (e: Estadia) => {
      const p = parqueadero.data;
      if (!p) throw new Error("No se cargaron los datos del parqueadero");
      return documentos.imprimir(p, `Copia del tiquete ${e.consecutivo}`, await lineasTiquete(p, e, true), {
        tipo: "tiquete",
        id: e.id,
        esCopia: true,
      });
    },
  });

  if (turno.isPending) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (turno.error) return <Aviso tipo="error">{mensajeError(turno.error)}</Aviso>;
  if (!turno.data)
    return (
      <div className="mx-auto max-w-xl">
        <Encabezado titulo="Entradas y salidas" descripcion="Abra su turno para empezar a operar." />
        <AbrirTurno />
      </div>
    );

  const t = turno.data;
  const buscado = filtro.trim().toUpperCase();
  const lista = (dentro.data ?? []).filter(
    (e) => !buscado || e.placa.includes(buscado) || e.consecutivo.includes(buscado),
  );
  const error = darSalida.error ?? reimprimir.error ?? dentro.error;

  return (
    <div className="mx-auto max-w-[90rem]">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.625rem] leading-tight font-bold tracking-tight">Entradas y salidas</h1>
          <p className="mt-1 text-sm text-slate-500">
            Turno de {sesion?.nombre ?? ""} desde el {formatearFechaHora(t.abierto_en)}, base de{" "}
            {formatearPesos(t.base_inicial)}
          </p>
        </div>
        <Link
          to="/operacion/turno"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:border-slate-400"
        >
          Turno y cierre
        </Link>
      </div>

      <Guia>
        Cuando llega un vehículo escriba la placa en el recuadro amarillo y presione Enter: se imprime el
        tiquete. Cuando sale, escanee el tiquete o escriba la placa en Salida y cobro, elija cómo paga y
        confirme. También puede usar Dar salida en la lista de vehículos dentro.
      </Guia>

      {/* En pantallas medianas entrada y salida van lado a lado con la lista debajo; en las
          anchas la salida ocupa una columna propia junto a la entrada y la lista. */}
      <div className="grid items-start gap-5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_25rem] xl:grid-rows-[auto_1fr]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <PanelEntrada
            turno={t}
            parqueadero={parqueadero.data}
            documentos={documentos}
            refEntrada={refEntrada}
          />
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-2 lg:row-start-2 xl:col-span-1 xl:col-start-1">
          {error && <Aviso tipo="error">{mensajeError(error)}</Aviso>}

          <section aria-label="Vehículos dentro">
            <div className="mb-2.5 flex items-center justify-between gap-4">
              <h2 className="text-base font-bold">
                Vehículos dentro{" "}
                <span className="font-normal text-slate-500">{dentro.data?.length ?? 0}</span>
              </h2>
              <Entrada
                maxLength={12}
                contenedor="w-60"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm placeholder:text-slate-400"
                placeholder="Buscar placa o tiquete"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
              />
            </div>
            <Tabla columnas={["Placa", "Vehículo", "Entró", "Tiempo", ""]}>
              {lista.map((e) => (
                <tr key={e.id} className={enSalida?.estadia.id === e.id ? "bg-blue-50" : "hover:bg-slate-50"}>
                  <Celda>
                    <Placa placa={e.placa} />
                  </Celda>
                  <Celda>
                    {e.tipo_vehiculo}
                    {e.suscripcion_id && (
                      <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-800">
                        Mensualidad
                      </span>
                    )}
                    <span className="block text-xs text-slate-500">{e.consecutivo}</span>
                  </Celda>
                  <Celda className="whitespace-nowrap text-slate-600">
                    {horaDeEntrada(e.entrada_en, ahora)}
                  </Celda>
                  <Celda className="font-semibold whitespace-nowrap">
                    {formatearDuracion(Math.max(0, Math.floor((ahora - Date.parse(e.entrada_en)) / 60_000)))}
                  </Celda>
                  <Celda className="text-right whitespace-nowrap">
                    <Boton className="mr-1.5 px-3 py-1.5" onClick={() => darSalida.mutate(e)}>
                      Dar salida
                    </Boton>
                    <Boton
                      variante="secundario"
                      className="px-2 py-1.5 align-middle"
                      onClick={() => reimprimir.mutate(e)}
                      disabled={reimprimir.isPending}
                      title="Reimprimir el tiquete"
                      aria-label={`Reimprimir el tiquete de ${e.placa}`}
                    >
                      <svg
                        aria-hidden
                        viewBox="0 0 20 20"
                        className="h-[18px] w-[18px]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      >
                        <path
                          d="M5.5 7.5V3h9v4.5M5.5 14.5h-2v-7h13v7h-2M6.5 12h7v5h-7z"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </Boton>
                  </Celda>
                </tr>
              ))}
              {lista.length === 0 && (
                <FilaVacia>
                  {buscado
                    ? "Ningún vehículo coincide con la búsqueda."
                    : "No hay vehículos dentro. Registre la primera entrada con la placa."}
                </FilaVacia>
              )}
            </Tabla>
          </section>
        </div>

        <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-1 xl:sticky xl:top-0 xl:row-span-2">
          <PanelSalida
            turno={t}
            parqueadero={parqueadero.data}
            documentos={documentos}
            refSalida={refSalida}
            enSalida={enSalida}
            setEnSalida={setEnSalida}
          />
          <VistaDocumento doc={documentos.ultimo} ancho={parqueadero.data?.ancho_papel ?? 80} />
        </div>
      </div>
    </div>
  );
}
