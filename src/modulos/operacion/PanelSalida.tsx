import { type FormEvent, type RefObject, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { formatearDuracion } from "@/core/operacion/cobro";
import { normalizarPlaca } from "@/core/operacion/placas";
import {
  type Estadia,
  type Liquidacion,
  buscarParaSalida,
  liquidar,
  registrarSalida,
} from "@/data/repositorios/estadias";
import type { Parqueadero } from "@/data/repositorios/parqueadero";
import type { Turno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useMediosPago } from "@/modulos/parqueadero/consultas";
import { Aviso, Boton, Campo, Entrada, Placa, mensajeError, numeroDe } from "@/ui/componentes";
import { EntradaPesos } from "@/ui/entradas";
import { useRefrescarOperacion } from "./consultas";
import { claseEntradaBusqueda } from "./PanelEntrada";
import { Panel } from "./Panel";
import { lineasRecibo, type useDocumentos } from "./documentos";

export interface EnSalida {
  estadia: Estadia;
  liquidacion: Liquidacion;
}

/** Prepara la salida de una estadía: calcula el cobro con la hora actual. */
export async function prepararSalida(estadia: Estadia): Promise<EnSalida> {
  return { estadia, liquidacion: await liquidar(estadia) };
}

const BILLETES = [10_000, 20_000, 50_000, 100_000];

export function PanelSalida({
  turno,
  parqueadero,
  documentos,
  refSalida,
  enSalida,
  setEnSalida,
}: {
  turno: Turno;
  parqueadero: Parqueadero | undefined;
  documentos: ReturnType<typeof useDocumentos>;
  refSalida: RefObject<HTMLInputElement | null>;
  enSalida: EnSalida | null;
  setEnSalida: (e: EnSalida | null) => void;
}) {
  const sesion = useSesion();
  const medios = useMediosPago();
  const refrescar = useRefrescarOperacion();
  const [texto, setTexto] = useState("");
  const [medioElegido, setMedioElegido] = useState<string | null>(null);
  const [recibidoTexto, setRecibidoTexto] = useState("");
  const [resultado, setResultado] = useState<{ tipo: "exito" | "error"; texto: string } | null>(null);

  // El efectivo primero: es el medio más usado.
  const activos = (medios.data ?? []).filter((m) => m.activo).sort((a, b) => b.es_efectivo - a.es_efectivo);
  const medioId = medioElegido ?? activos.find((m) => m.es_efectivo)?.id ?? activos[0]?.id ?? null;
  const medio = activos.find((m) => m.id === medioId);
  const total = enSalida?.liquidacion.detalle.total ?? 0;
  const recibido = medio?.es_efectivo ? numeroDe(recibidoTexto) : null;
  const recibidoInvalido = recibido != null && (!Number.isInteger(recibido) || recibido < 0);
  const faltaEfectivo = recibido != null && !recibidoInvalido && recibido < total;

  function limpiarCobro() {
    setMedioElegido(null);
    setRecibidoTexto("");
  }

  const buscar = useMutation({
    mutationFn: async () => prepararSalida(await buscarParaSalida(normalizarPlaca(texto))),
    onSuccess: (s) => {
      limpiarCobro();
      setEnSalida(s);
      setResultado(null);
    },
    onError: (e) => {
      setEnSalida(null);
      setResultado({ tipo: "error", texto: mensajeError(e) });
    },
  });

  const cobrar = useMutation({
    mutationFn: async () => {
      if (!enSalida) throw new Error("Busque primero el vehículo");
      if (total > 0 && !medioId) throw new Error("Elija el medio de pago");
      // La salida es cuando se cobra, no cuando se buscó el vehículo. Si con la hora de ahora
      // el valor cambió (pasó la gracia o una fracción), se muestra el nuevo y se confirma otra vez.
      const fresca = await liquidar(enSalida.estadia);
      if (fresca.detalle.total !== total) {
        setEnSalida({ estadia: enSalida.estadia, liquidacion: fresca });
        throw new Error(
          `Pasó más tiempo y el valor cambió a ${formatearPesos(fresca.detalle.total)}. Revise y confirme de nuevo.`,
        );
      }
      const e = await registrarSalida(sesion, turno.id, enSalida.estadia, fresca, {
        medio_pago_id: medioId ?? "",
        recibido: total > 0 ? recibido : null,
      });
      const problema = parqueadero
        ? await documentos.imprimir(
            parqueadero,
            e.consecutivo_recibo ? `Recibo ${e.consecutivo_recibo}` : `Salida ${e.placa}`,
            lineasRecibo(parqueadero, e),
            { tipo: "recibo", id: e.id },
          )
        : null;
      return { e, problema };
    },
    onSuccess: ({ e, problema }) => {
      const cambio = e.recibido != null && e.valor != null ? e.recibido - e.valor : null;
      setResultado({
        tipo: "exito",
        texto:
          `Salida de ${e.placa} registrada` +
          (e.valor ? ` por ${formatearPesos(e.valor)}` : " sin cobro") +
          (cambio ? `. Cambio: ${formatearPesos(cambio)}` : "") +
          "." +
          (problema ? ` El recibo no se imprimió: ${problema}.` : ""),
      });
      setEnSalida(null);
      setTexto("");
      limpiarCobro();
      refrescar();
      refSalida.current?.focus();
    },
    onError: (e) => setResultado({ tipo: "error", texto: mensajeError(e) }),
  });

  function enviarBusqueda(ev: FormEvent) {
    ev.preventDefault();
    if (normalizarPlaca(texto) && !buscar.isPending) buscar.mutate();
  }

  function enviarCobro(ev: FormEvent) {
    ev.preventDefault();
    if (!faltaEfectivo && !recibidoInvalido && !cobrar.isPending) cobrar.mutate();
  }

  const e = enSalida?.estadia;
  const d = enSalida?.liquidacion.detalle;

  return (
    <Panel titulo="Salida y cobro" tecla="F4">
      <form onSubmit={enviarBusqueda} className="flex gap-2">
        <Campo etiqueta="Placa o código del tiquete" className="block flex-1">
          <Entrada
            id="buscar-salida"
            ref={refSalida}
            className={claseEntradaBusqueda}
            value={texto}
            onChange={(ev) => setTexto(ev.target.value)}
            placeholder="Escanee o escriba"
            autoComplete="off"
            maxLength={20}
          />
        </Campo>
        <Boton
          type="submit"
          variante="secundario"
          className="mt-6 self-start py-[0.9rem]"
          disabled={buscar.isPending}
        >
          Buscar
        </Boton>
      </form>

      {e && d && (
        <form onSubmit={enviarCobro} className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <Placa placa={e.placa} tamano="grande" />
            <span className="text-sm text-slate-500">
              {e.tipo_vehiculo} · {e.consecutivo}
            </span>
          </div>
          <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-y-1 text-sm">
            <dt className="text-slate-500">Entrada</dt>
            <dd>{formatearFechaHora(e.entrada_en)}</dd>
            <dt className="text-slate-500">Salida</dt>
            <dd>{formatearFechaHora(enSalida.liquidacion.salida_en)}</dd>
            <dt className="text-slate-500">Tiempo</dt>
            <dd>{formatearDuracion(d.minutos)}</dd>
          </dl>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {d.lineas.slice(1).map((l, i) => (
                <tr key={i}>
                  <td className="py-0.5 text-slate-600">{l.concepto}</td>
                  <td className="py-0.5 pl-4 text-right align-bottom whitespace-nowrap">
                    {formatearPesos(l.valor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex items-baseline justify-between border-t border-slate-200 pt-3">
            <span className="text-lg font-bold">Total</span>
            <span className="font-placa text-[2.75rem] leading-none font-bold tabular-nums">
              {formatearPesos(total)}
            </span>
          </div>

          {total > 0 && (
            <>
              <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Medio de pago">
                {activos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={medioId === m.id}
                    onClick={() => setMedioElegido(m.id)}
                    className={`rounded-lg border px-2.5 py-2 text-sm ${
                      medioId === m.id
                        ? "border-marca bg-blue-50 font-bold text-slate-900 shadow-[inset_0_0_0_1px_var(--color-marca)]"
                        : "border-slate-300 bg-white hover:border-slate-400"
                    }`}
                  >
                    {m.nombre}
                  </button>
                ))}
              </div>
              {medio?.es_efectivo ? (
                <div className="mt-3">
                  <Campo etiqueta="Recibido (opcional, para calcular el cambio)" className="block">
                    <EntradaPesos
                      max={100_000_000}
                      id="recibido"
                      valor={numeroDe(recibidoTexto)}
                      onCambio={(n) => setRecibidoTexto(n == null ? "" : String(n))}
                    />
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {BILLETES.filter((b) => b >= total)
                        .slice(0, 3)
                        .map((b) => (
                          <Boton
                            key={b}
                            type="button"
                            variante="secundario"
                            className="whitespace-nowrap"
                            onClick={() => setRecibidoTexto(String(b))}
                          >
                            {formatearPesos(b)}
                          </Boton>
                        ))}
                    </div>
                  </Campo>
                  {recibidoInvalido && <p className="mt-2 text-sm text-red-700">Escriba un valor en pesos</p>}
                  {recibido != null && !recibidoInvalido && (
                    <p
                      className={`mt-2 font-placa text-2xl font-bold ${faltaEfectivo ? "text-red-700" : "text-green-800"}`}
                    >
                      {faltaEfectivo
                        ? `Faltan ${formatearPesos(total - recibido)}`
                        : `Cambio: ${formatearPesos(recibido - total)}`}
                    </p>
                  )}
                </div>
              ) : null}
            </>
          )}

          <div className="mt-4 flex gap-2">
            <Boton
              type="submit"
              className="flex-1 py-3 text-base"
              disabled={faltaEfectivo || recibidoInvalido || cobrar.isPending}
            >
              {total > 0 ? `Cobrar ${formatearPesos(total)} y dar salida` : "Dar salida sin cobro"}
            </Boton>
            <Boton
              type="button"
              variante="secundario"
              onClick={() => {
                setEnSalida(null);
                limpiarCobro();
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      )}
      {resultado && <Aviso tipo={resultado.tipo}>{resultado.texto}</Aviso>}
    </Panel>
  );
}
