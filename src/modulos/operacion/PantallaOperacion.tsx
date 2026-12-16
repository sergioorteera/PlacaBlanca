import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { formatearDuracion } from "@/core/operacion/cobro";
import type { Estadia } from "@/data/repositorios/estadias";
import { useSesion } from "@/modulos/acceso/sesion";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import { Aviso, Boton, Celda, Encabezado, Entrada, Tabla, mensajeError } from "@/ui/componentes";
import { AbrirTurno } from "./AbrirTurno";
import { useAhora, useTurnoAbierto, useVehiculosDentro } from "./consultas";
import { lineasTiquete, useDocumentos } from "./documentos";
import { PanelEntrada } from "./PanelEntrada";
import { type EnSalida, PanelSalida, prepararSalida } from "./PanelSalida";
import { VistaDocumento } from "./VistaDocumento";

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

  // Atajos de teclado: F2 entrada, F4 salida.
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        refEntrada.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        refSalida.current?.focus();
      }
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, []);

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
      <div>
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
    <div className="max-w-6xl">
      <Encabezado
        titulo="Entradas y salidas"
        descripcion={`Turno de ${sesion?.nombre ?? ""} abierto el ${formatearFechaHora(t.abierto_en)} con base de ${formatearPesos(t.base_inicial)}`}
      >
        <Link
          to="/operacion/turno"
          className="rounded border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-100"
        >
          Turno y cierre
        </Link>
      </Encabezado>

      <div className="grid gap-6 lg:grid-cols-2">
        <PanelEntrada
          turno={t}
          parqueadero={parqueadero.data}
          documentos={documentos}
          refEntrada={refEntrada}
        />
        <PanelSalida
          turno={t}
          parqueadero={parqueadero.data}
          documentos={documentos}
          refSalida={refSalida}
          enSalida={enSalida}
          setEnSalida={setEnSalida}
        />
      </div>

      {error && <Aviso tipo="error">{mensajeError(error)}</Aviso>}

      <div className="mt-2 mb-3 flex items-end justify-between gap-4">
        <h2 className="text-lg font-semibold">Vehículos dentro ({dentro.data?.length ?? 0})</h2>
        <Entrada
          maxLength={12}
          contenedor="w-56"
          className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Filtrar por placa o tiquete"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        />
      </div>
      <Tabla columnas={["Placa", "Tipo", "Tiquete", "Entrada", "Tiempo", ""]}>
        {lista.map((e) => (
          <tr key={e.id} className={enSalida?.estadia.id === e.id ? "bg-blue-50" : undefined}>
            <Celda className="font-mono font-semibold tracking-wider">{e.placa}</Celda>
            <Celda>
              {e.tipo_vehiculo}
              {e.suscripcion_id && <span className="ml-2 text-xs text-green-700">Mensualidad</span>}
            </Celda>
            <Celda>{e.consecutivo}</Celda>
            <Celda>{formatearFechaHora(e.entrada_en)}</Celda>
            <Celda>
              {formatearDuracion(Math.max(0, Math.floor((ahora - Date.parse(e.entrada_en)) / 60_000)))}
            </Celda>
            <Celda className="text-right whitespace-nowrap">
              <Boton variante="secundario" className="mr-2" onClick={() => darSalida.mutate(e)}>
                Dar salida
              </Boton>
              <Boton
                variante="secundario"
                onClick={() => reimprimir.mutate(e)}
                disabled={reimprimir.isPending}
              >
                Reimprimir
              </Boton>
            </Celda>
          </tr>
        ))}
        {lista.length === 0 && (
          <tr>
            <Celda className="text-slate-500">
              {buscado ? "Ningún vehículo coincide." : "No hay vehículos dentro."}
            </Celda>
          </tr>
        )}
      </Tabla>

      <div className="mt-6 max-w-md">
        <VistaDocumento doc={documentos.ultimo} ancho={parqueadero.data?.ancho_papel ?? 80} />
      </div>
    </div>
  );
}
