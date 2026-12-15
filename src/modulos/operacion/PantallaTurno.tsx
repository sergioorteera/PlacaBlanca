import { type FormEvent, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type Conteo, validarConteo } from "@/core/caja/arqueo";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { puede } from "@/core/permisos";
import { enEscritorio } from "@/data/plataforma/nativo";
import { listarMovimientos, registrarMovimiento } from "@/data/repositorios/caja";
import { type Turno, cerrarTurno, resumenTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Casilla,
  Dialogo,
  Encabezado,
  Tarjeta,
  claseEntrada,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";
import { AbrirTurno } from "./AbrirTurno";
import { ArqueoCaja, totalConteoSeguro } from "./ArqueoCaja";
import { useRefrescarOperacion, useResumenTurno, useTurnoAbierto } from "./consultas";
import { lineasCierre, useDocumentos } from "./documentos";
import { VistaDocumento } from "./VistaDocumento";

export function textoDiferencia(d: number) {
  if (d === 0) return "La caja cuadra.";
  return d > 0 ? `Sobran ${formatearPesos(d)}.` : `Faltan ${formatearPesos(-d)}.`;
}

/**
 * Turno del usuario: resumen, retiros e ingresos de efectivo y cierre. Para el cajero el cierre
 * es ciego: no ve cuánto debería haber ni la diferencia; eso lo revisa el administrador.
 */
export function PantallaTurno() {
  const sesion = useSesion();
  const turno = useTurnoAbierto();
  const parqueadero = useParqueadero();
  const resumen = useResumenTurno(turno.data?.id);
  const documentos = useDocumentos(sesion);
  const refrescar = useRefrescarOperacion();
  const ciego = !puede(sesion, "ver_contabilidad");

  const [conArqueo, setConArqueo] = useState(true);
  const [conteo, setConteo] = useState<Conteo>({});
  const [contadoTexto, setContadoTexto] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [cerrado, setCerrado] = useState<{
    consecutivo: string;
    diferencia: number;
    problema: string | null;
  } | null>(null);

  const errorArqueo = conArqueo ? validarConteo(conteo) : null;
  // Con el arqueo vacío no se cierra: un clic de más dejaría el turno cerrado en $ 0. Una caja
  // realmente vacía se cierra sin arqueo, escribiendo 0.
  const arqueoVacio = conArqueo && !Object.values(conteo).some((c) => c != null && c > 0);
  const contado = conArqueo ? totalConteoSeguro(conteo) : numeroDe(contadoTexto);
  const contadoInvalido =
    contado == null || !Number.isInteger(contado) || contado < 0 || errorArqueo != null || arqueoVacio;

  const cerrar = useMutation({
    mutationFn: async () => {
      const t = turno.data;
      if (!t || contado == null) throw new Error("No hay turno abierto");
      const cerradoT = await cerrarTurno(sesion, t.id, contado, conArqueo ? conteo : null);
      // El turno ya quedó cerrado: lo que falle al imprimir se informa, no se trata como un
      // cierre fallido.
      let problema: string | null;
      try {
        const p = parqueadero.data;
        if (!p) throw new Error("No se cargaron los datos del parqueadero");
        // El resumen se vuelve a leer: es el que queda impreso con el cierre.
        const r = await resumenTurno(t.id);
        problema = await documentos.imprimir(
          p,
          `Cierre ${cerradoT.consecutivo_cierre}`,
          await lineasCierre(p, t.id, r, { ciego }),
          { tipo: "cierre", id: t.id },
        );
      } catch (e) {
        problema = mensajeError(e);
      }
      return {
        consecutivo: cerradoT.consecutivo_cierre ?? "",
        diferencia: cerradoT.diferencia ?? 0,
        problema,
      };
    },
    onSuccess: (r) => {
      setCerrado(r);
      setConfirmando(false);
      setContadoTexto("");
      setConteo({});
      refrescar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!contadoInvalido) setConfirmando(true);
  }

  const ancho = parqueadero.data?.ancho_papel ?? 80;

  if (turno.isPending) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (turno.error) return <Aviso tipo="error">{mensajeError(turno.error)}</Aviso>;

  if (!turno.data) {
    return (
      <div className="max-w-3xl">
        <Encabezado titulo="Turno y cierre" />
        {cerrado && (
          <Tarjeta titulo={`Turno cerrado (${cerrado.consecutivo})`}>
            <p className="text-sm">
              {ciego
                ? "Entregue el efectivo y el cierre impreso al administrador."
                : textoDiferencia(cerrado.diferencia)}
            </p>
            {cerrado.problema && (
              <p className="mt-1 text-sm text-amber-800">El cierre no se imprimió: {cerrado.problema}.</p>
            )}
          </Tarjeta>
        )}
        <AbrirTurno />
        <div className="max-w-md">
          <VistaDocumento doc={documentos.ultimo} ancho={ancho} />
        </div>
      </div>
    );
  }

  const t = turno.data;
  const r = resumen.data;

  return (
    <div className="max-w-3xl">
      <Encabezado
        titulo="Turno y cierre"
        descripcion={`Abierto el ${formatearFechaHora(t.abierto_en)} por ${sesion?.nombre ?? ""} con base de ${formatearPesos(t.base_inicial)}`}
      >
        <Link
          to="/operacion"
          className="rounded border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-100"
        >
          Volver a entradas y salidas
        </Link>
      </Encabezado>

      {resumen.error && <Aviso tipo="error">{mensajeError(resumen.error)}</Aviso>}
      {r && (
        <Tarjeta titulo="Resumen del turno">
          <div className={`grid gap-4 text-center ${ciego ? "grid-cols-2" : "mb-4 grid-cols-3"}`}>
            <div>
              <div className="text-2xl font-bold">{r.entradas}</div>
              <div className="text-xs text-slate-500">Entradas</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{r.salidas}</div>
              <div className="text-xs text-slate-500">Salidas</div>
            </div>
            {!ciego && (
              <div>
                <div className="text-2xl font-bold">{formatearPesos(r.total)}</div>
                <div className="text-xs text-slate-500">Recaudado</div>
              </div>
            )}
          </div>
          {!ciego && (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {r.porMedio.map((m) => (
                  <tr key={m.id}>
                    <td className="py-1.5">
                      {m.nombre} <span className="text-slate-500">({m.cantidad})</span>
                    </td>
                    <td className="py-1.5 text-right">{formatearPesos(m.total)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-1.5">Efectivo que debe haber en caja</td>
                  <td className="py-1.5 text-right">{formatearPesos(r.efectivoEsperado)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </Tarjeta>
      )}

      <MovimientosCaja turno={t} />

      <Tarjeta titulo={ciego ? "Cerrar turno (cierre ciego)" : "Cerrar turno"}>
        {ciego && (
          <p className="mb-3 text-sm text-slate-600">
            Cuente el efectivo del cajón, incluida la base. El administrador revisa si cuadra.
          </p>
        )}
        <form onSubmit={enviar}>
          <Casilla
            etiqueta="Contar billetes y monedas (arqueo)"
            marcada={conArqueo}
            onCambio={setConArqueo}
          />
          {conArqueo ? (
            <ArqueoCaja conteo={conteo} onCambio={setConteo} />
          ) : (
            <Campo
              etiqueta="Efectivo contado en caja"
              error={contadoTexto && contadoInvalido ? "Escriba un valor en pesos" : undefined}
            >
              <input
                className={`${claseEntrada} max-w-sm`}
                type="number"
                min={0}
                step={50}
                value={contadoTexto}
                onChange={(e) => setContadoTexto(e.target.value)}
              />
            </Campo>
          )}
          {errorArqueo && <p className="mt-2 text-sm text-red-700">{errorArqueo}</p>}
          <Boton type="submit" className="mt-4" disabled={contadoInvalido}>
            Cerrar turno
          </Boton>
        </form>
      </Tarjeta>

      <Dialogo titulo="Cerrar turno" abierto={confirmando} onCerrar={() => setConfirmando(false)}>
        {contado != null && (
          <p className="text-sm">
            Efectivo contado: <strong>{formatearPesos(contado)}</strong>.{" "}
            {!ciego && r ? textoDiferencia(contado - r.efectivoEsperado) + " " : ""}
            Después de cerrar no podrá registrar más operaciones en este turno.
          </p>
        )}
        {cerrar.error && <Aviso tipo="error">{mensajeError(cerrar.error)}</Aviso>}
        <AccionesDialogo>
          <Boton variante="secundario" onClick={() => setConfirmando(false)}>
            Cancelar
          </Boton>
          <Boton onClick={() => cerrar.mutate()} disabled={cerrar.isPending} autoFocus>
            Cerrar e imprimir
          </Boton>
        </AccionesDialogo>
      </Dialogo>
    </div>
  );
}

/** Retiros (por ejemplo, llevar efectivo a la caja fuerte) e ingresos (sencillo) del turno. */
function MovimientosCaja({ turno }: { turno: Turno }) {
  const sesion = useSesion();
  const refrescar = useRefrescarOperacion();
  const movimientos = useQuery({
    queryKey: ["movimientos", turno.id],
    queryFn: () => listarMovimientos(turno.id),
    enabled: enEscritorio(),
  });
  const [tipo, setTipo] = useState<"retiro" | "ingreso">("retiro");
  const [valorTexto, setValorTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const valor = numeroDe(valorTexto);
  const valido = valor != null && Number.isInteger(valor) && valor > 0 && motivo.trim().length > 0;

  const registrar = useMutation({
    mutationFn: () => registrarMovimiento(sesion, turno.id, { tipo, valor: valor ?? 0, motivo }),
    onSuccess: () => {
      setValorTexto("");
      setMotivo("");
      void movimientos.refetch();
      refrescar();
    },
  });

  return (
    <Tarjeta titulo="Retiros e ingresos de efectivo">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valido && !registrar.isPending) registrar.mutate();
        }}
      >
        <select
          className="rounded border border-slate-300 px-2 py-2 text-sm"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as "retiro" | "ingreso")}
          aria-label="Tipo de movimiento"
        >
          <option value="retiro">Retiro</option>
          <option value="ingreso">Ingreso</option>
        </select>
        <input
          className="w-36 rounded border border-slate-300 px-3 py-2 text-sm"
          type="number"
          min={1}
          step={1}
          placeholder="Valor"
          value={valorTexto}
          onChange={(e) => setValorTexto(e.target.value)}
        />
        <input
          className="min-w-48 flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
          placeholder="Motivo (ej. a caja fuerte, sencillo)"
          value={motivo}
          maxLength={120}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <Boton type="submit" variante="secundario" disabled={!valido || registrar.isPending}>
          Registrar
        </Boton>
      </form>
      {registrar.error && <Aviso tipo="error">{mensajeError(registrar.error)}</Aviso>}
      {movimientos.data && movimientos.data.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {movimientos.data.map((m) => (
            <li key={m.id} className="flex justify-between py-1.5">
              <span>
                <span className={m.tipo === "retiro" ? "text-red-700" : "text-green-800"}>
                  {m.tipo === "retiro" ? "Retiro" : "Ingreso"}
                </span>{" "}
                · {m.motivo} <span className="text-slate-500">· {formatearFechaHora(m.fecha)}</span>
              </span>
              <span>{formatearPesos(m.tipo === "retiro" ? -m.valor : m.valor)}</span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}
