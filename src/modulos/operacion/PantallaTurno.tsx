import { type FormEvent, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { cerrarTurno, resumenTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Dialogo,
  Encabezado,
  Tarjeta,
  claseEntrada,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";
import { AbrirTurno } from "./AbrirTurno";
import { useRefrescarOperacion, useResumenTurno, useTurnoAbierto } from "./consultas";
import { lineasCierre, useDocumentos } from "./documentos";
import { VistaDocumento } from "./VistaDocumento";

function textoDiferencia(d: number) {
  if (d === 0) return "La caja cuadra.";
  return d > 0 ? `Sobran ${formatearPesos(d)}.` : `Faltan ${formatearPesos(-d)}.`;
}

export function PantallaTurno() {
  const sesion = useSesion();
  const turno = useTurnoAbierto();
  const parqueadero = useParqueadero();
  const resumen = useResumenTurno(turno.data?.id);
  const documentos = useDocumentos(sesion);
  const refrescar = useRefrescarOperacion();
  const [contadoTexto, setContadoTexto] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [cerrado, setCerrado] = useState<{
    consecutivo: string;
    diferencia: number;
    problema: string | null;
  } | null>(null);

  const contado = numeroDe(contadoTexto);
  const contadoInvalido = contado == null || !Number.isInteger(contado) || contado < 0;

  const cerrar = useMutation({
    mutationFn: async () => {
      const t = turno.data;
      if (!t || contado == null) throw new Error("No hay turno abierto");
      const cerradoT = await cerrarTurno(sesion, t.id, contado);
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
          await lineasCierre(p, t.id, r),
          {
            tipo: "cierre",
            id: t.id,
          },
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
            <p className="text-sm">{textoDiferencia(cerrado.diferencia)}</p>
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
        descripcion={`Abierto el ${formatearFechaHora(t.abierto_en)} por ${sesion?.nombre ?? ""}`}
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
          <div className="mb-4 grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{r.entradas}</div>
              <div className="text-xs text-slate-500">Entradas</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{r.salidas}</div>
              <div className="text-xs text-slate-500">Salidas</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{formatearPesos(r.total)}</div>
              <div className="text-xs text-slate-500">Recaudado</div>
            </div>
          </div>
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
              <tr>
                <td className="py-1.5">Base inicial</td>
                <td className="py-1.5 text-right">{formatearPesos(t.base_inicial)}</td>
              </tr>
              <tr className="font-semibold">
                <td className="py-1.5">Efectivo que debe haber en caja</td>
                <td className="py-1.5 text-right">{formatearPesos(r.efectivoEsperado)}</td>
              </tr>
            </tbody>
          </table>
        </Tarjeta>
      )}

      <Tarjeta titulo="Cerrar turno">
        <form onSubmit={enviar} className="max-w-sm">
          <Campo
            etiqueta="Efectivo contado en caja"
            error={contadoTexto && contadoInvalido ? "Escriba un valor en pesos" : undefined}
          >
            <input
              className={claseEntrada}
              type="number"
              min={0}
              step={50}
              value={contadoTexto}
              onChange={(e) => setContadoTexto(e.target.value)}
            />
          </Campo>
          <Boton type="submit" disabled={contadoInvalido}>
            Cerrar turno
          </Boton>
        </form>
      </Tarjeta>

      <Dialogo titulo="Cerrar turno" abierto={confirmando} onCerrar={() => setConfirmando(false)}>
        {r && contado != null && (
          <p className="text-sm">
            Efectivo contado: <strong>{formatearPesos(contado)}</strong>.{" "}
            {textoDiferencia(contado - r.efectivoEsperado)} Después de cerrar no podrá registrar más
            operaciones en este turno.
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
