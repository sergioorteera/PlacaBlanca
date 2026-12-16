import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { ahoraIso } from "@/core/fechas";
import {
  type EstadoMensualidad,
  NOMBRE_ESTADO_MENSUALIDAD,
  diasRestantes,
  estadoMensualidad,
  formatearFecha,
  ultimoDia,
} from "@/core/mensualidades/vigencia";
import { plantillaReciboMensualidad } from "@/core/operacion/documentos";
import type { FilaMensualidad, Mensualidad } from "@/data/repositorios/mensualidades";
import type { Parqueadero } from "@/data/repositorios/parqueadero";
import { useSesion } from "@/modulos/acceso/sesion";
import { useRefrescarOperacion, useTurnoAbierto } from "@/modulos/operacion/consultas";
import { useDocumentos } from "@/modulos/operacion/documentos";
import { VistaDocumento } from "@/modulos/operacion/VistaDocumento";
import { claves, useMensualidades, useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  Aviso,
  Boton,
  Celda,
  Encabezado,
  Entrada,
  FilaVacia,
  Guia,
  Insignia,
  Tabla,
  mensajeError,
} from "@/ui/componentes";
import { DialogoVenta } from "./DialogoVenta";

const TONO: Record<EstadoMensualidad, "verde" | "gris" | "azul" | "ambar" | "rojo"> = {
  futura: "azul",
  vigente: "verde",
  por_vencer: "ambar",
  vencida: "rojo",
  anulada: "gris",
};

type Filtro = "todas" | "por_vencer" | "vencida";

function lineasRecibo(p: Parqueadero, m: Mensualidad, esCopia = false) {
  if (!m.consecutivo_recibo) throw new Error("La mensualidad no tiene recibo");
  return plantillaReciboMensualidad(p, p.ancho_papel, {
    consecutivo_recibo: m.consecutivo_recibo,
    cliente: m.cliente,
    documento: m.documento ? `${m.tipo_documento} ${m.documento}` : "",
    placa: m.placa,
    tipo_vehiculo: m.tipo_vehiculo,
    plan: m.plan,
    desde: formatearFecha(m.inicio),
    hasta: ultimoDia(m.fin),
    total: m.valor,
    medio_pago: m.medio_pago ?? "",
    recibido: m.recibido,
    cajero: m.cajero ?? "",
    esCopia,
  });
}

export function PantallaMensualidades() {
  const sesion = useSesion();
  const turno = useTurnoAbierto();
  const parqueadero = useParqueadero();
  const mensualidades = useMensualidades();
  const documentos = useDocumentos(sesion);
  const refrescar = useRefrescarOperacion();
  const qc = useQueryClient();
  const [dialogo, setDialogo] = useState<{ renovar: FilaMensualidad | null } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [buscar, setBuscar] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  const ahora = ahoraIso();
  const filas = (mensualidades.data ?? []).map((m) => ({
    ...m,
    situacion: estadoMensualidad({ ...m, inicio: m.cubierta_desde ?? m.inicio }, ahora),
  }));
  const cuenta = (e: EstadoMensualidad) => filas.filter((f) => f.situacion === e).length;
  const texto = buscar.trim().toLowerCase();
  const visibles = filas.filter(
    (f) =>
      (filtro === "todas" || f.situacion === filtro) &&
      (!texto || f.placa.toLowerCase().includes(texto) || f.cliente.toLowerCase().includes(texto)),
  );

  const imprimir = useMutation({
    mutationFn: async ({ m, esCopia }: { m: Mensualidad; esCopia: boolean }) => {
      const p = parqueadero.data;
      if (!p) throw new Error("No se cargaron los datos del parqueadero");
      return documentos.imprimir(p, `Recibo ${m.consecutivo_recibo}`, lineasRecibo(p, m, esCopia), {
        tipo: "recibo",
        id: m.id,
        esCopia,
      });
    },
  });

  async function alVender(m: Mensualidad) {
    setDialogo(null);
    void qc.invalidateQueries({ queryKey: claves.mensualidades });
    refrescar();
    const problema = await imprimir.mutateAsync({ m, esCopia: false }).catch((e: unknown) => mensajeError(e));
    setAviso(
      `Mensualidad de ${m.placa} hasta el ${ultimoDia(m.fin)} por ${formatearPesos(m.valor)}, recibo ${m.consecutivo_recibo}.` +
        (problema ? ` El recibo no se imprimió: ${problema}.` : ""),
    );
  }

  const pestana = (f: Filtro, etiqueta: string) => (
    <button
      className={`rounded-lg border px-3 py-1.5 text-sm ${filtro === f ? "border-marca bg-marca font-semibold text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
      onClick={() => setFiltro(f)}
    >
      {etiqueta}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <Encabezado titulo="Mensualidades" descripcion="Clientes fijos: vender, renovar y ver vencimientos.">
        <Boton onClick={() => setDialogo({ renovar: null })} disabled={!turno.data}>
          Vender mensualidad
        </Boton>
      </Encabezado>
      <Guia
        pasos={[
          "Presione Vender mensualidad, escriba la placa y los datos del cliente y elija el plan.",
          "Cobre el valor: queda en la caja de su turno y se imprime el recibo.",
          "Cuando esté por vencer, aparece en Por vencer y en Inicio. Renuévela desde la misma lista.",
        ]}
      >
        Los clientes fijos pagan por adelantado y mientras la mensualidad esté vigente su vehículo entra y
        sale sin cobro. Para vender o renovar necesita tener el turno abierto.
      </Guia>
      {turno.data === null && (
        <p className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Para vender o renovar abra su turno en{" "}
          <Link to="/operacion" className="underline">
            Entradas y salidas
          </Link>
          : el pago entra a su caja.
        </p>
      )}
      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {(mensualidades.error ?? imprimir.error) && (
        <Aviso tipo="error">{mensajeError(mensualidades.error ?? imprimir.error)}</Aviso>
      )}

      <div className="mt-4 mb-3 flex flex-wrap items-center gap-2">
        {pestana("todas", `Todas (${filas.length})`)}
        {pestana("por_vencer", `Por vencer (${cuenta("por_vencer")})`)}
        {pestana("vencida", `Vencidas (${cuenta("vencida")})`)}
        <Entrada
          contenedor="ml-auto w-64"
          className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Buscar por placa o cliente"
          maxLength={40}
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
      </div>

      <Tabla columnas={["Placa", "Cliente", "Teléfono", "Plan", "Hasta", "Estado", ""]}>
        {visibles.map((m) => {
          const dias = diasRestantes(m.fin, ahora);
          return (
            <tr key={m.id}>
              <Celda className="font-mono font-semibold tracking-wider">{m.placa}</Celda>
              <Celda>{m.cliente}</Celda>
              <Celda>{m.telefono}</Celda>
              <Celda>{m.plan}</Celda>
              <Celda>
                {ultimoDia(m.fin)}
                {m.situacion === "por_vencer" && (
                  <span className="ml-1 text-xs text-amber-800">
                    ({dias} {dias === 1 ? "día" : "días"})
                  </span>
                )}
              </Celda>
              <Celda>
                <Insignia tono={TONO[m.situacion]}>{NOMBRE_ESTADO_MENSUALIDAD[m.situacion]}</Insignia>
              </Celda>
              <Celda className="text-right whitespace-nowrap">
                <Boton
                  variante="secundario"
                  className="mr-2"
                  disabled={!turno.data}
                  onClick={() => setDialogo({ renovar: m })}
                >
                  Renovar
                </Boton>
                <Boton
                  variante="secundario"
                  disabled={!m.consecutivo_recibo || imprimir.isPending}
                  onClick={() => imprimir.mutate({ m, esCopia: true })}
                >
                  Reimprimir
                </Boton>
              </Celda>
            </tr>
          );
        })}
        {visibles.length === 0 && (
          <FilaVacia>
            {filas.length === 0
              ? "Aún no hay mensualidades. Use Vender mensualidad para registrar el primer cliente fijo."
              : "Ninguna mensualidad coincide."}
          </FilaVacia>
        )}
      </Tabla>

      <div className="mt-6 max-w-md">
        <VistaDocumento doc={documentos.ultimo} ancho={parqueadero.data?.ancho_papel ?? 80} />
      </div>

      {dialogo && turno.data && (
        <DialogoVenta
          turno={turno.data}
          renovar={dialogo.renovar}
          onCerrar={() => setDialogo(null)}
          onVendida={(m) => void alVender(m)}
        />
      )}
    </div>
  );
}
