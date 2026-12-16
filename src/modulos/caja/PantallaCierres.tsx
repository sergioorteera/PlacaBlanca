/** Todos los turnos con su cuadre, para el administrador. Puede cerrar un turno abandonado. */
import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { enEscritorio } from "@/data/plataforma/nativo";
import { type FilaTurno, listarTurnos } from "@/data/repositorios/caja";
import { cerrarTurno, resumenTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useRefrescarOperacion } from "@/modulos/operacion/consultas";
import { lineasCierre, useDocumentos } from "@/modulos/operacion/documentos";
import { VistaDocumento } from "@/modulos/operacion/VistaDocumento";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Celda,
  Dialogo,
  Encabezado,
  FilaVacia,
  Guia,
  Insignia,
  Tabla,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";
import { EntradaPesos } from "@/ui/entradas";

const claveTurnos = ["turnos"] as const;

function Diferencia({ valor }: { valor: number | null }) {
  if (valor == null) return <span className="text-slate-400">—</span>;
  if (valor === 0) return <Insignia tono="verde">Cuadra</Insignia>;
  return (
    <span className={valor < 0 ? "font-semibold text-red-700" : "font-semibold text-amber-800"}>
      {valor < 0 ? "Faltan " : "Sobran "}
      {formatearPesos(Math.abs(valor))}
    </span>
  );
}

/** Fecha de apertura y horas del turno; si cerró otro día, la fecha completa del cierre. */
function HorarioTurno({ abierto, cerrado }: { abierto: string; cerrado: string | null }) {
  const [diaA, horaA] = formatearFechaHora(abierto).split(" ");
  const [diaC, horaC] = cerrado ? formatearFechaHora(cerrado).split(" ") : [];
  return (
    <>
      <div>{diaA}</div>
      <div className="text-xs text-slate-500">
        {horaA} a {!cerrado ? "sin cerrar" : diaA === diaC ? horaC : `${diaC} ${horaC}`}
      </div>
    </>
  );
}

/** Retiros, ingresos y gastos del cajón: lo que separa el esperado de base + cobrado en efectivo. */
function Ajustes({ turno: t }: { turno: FilaTurno }) {
  if (t.efectivo_esperado == null) return null;
  const ajuste = t.efectivo_esperado - t.base_inicial - t.cobrado_efectivo;
  if (ajuste === 0) return null;
  return (
    <div className="text-xs text-slate-500">
      {ajuste < 0 ? "−" : "+"}
      {formatearPesos(Math.abs(ajuste))} retiros, ingresos y gastos
    </div>
  );
}

/** Un sobrante igual a lo cobrado por otros medios casi siempre es que se contó como efectivo. */
function PosibleConteoDeOtrosMedios({ turno: t }: { turno: FilaTurno }) {
  const otros = t.otrosMedios.reduce((s, m) => s + m.total, 0);
  if (!t.diferencia || t.diferencia <= 0 || t.diferencia !== otros) return null;
  return (
    <div className="mt-1 max-w-[11rem] text-xs whitespace-normal text-slate-600">
      Es igual a lo cobrado por otros medios de pago: probablemente se contó como efectivo.
    </div>
  );
}

/** Lo cobrado por medios que no son efectivo: no está en el cajón y no entra en el cuadre. */
function OtrosMedios({ medios }: { medios: FilaTurno["otrosMedios"] }) {
  if (medios.length === 0) return <span className="text-slate-400">—</span>;
  return (
    <div className="text-sm">
      {medios.map((m) => (
        <div key={m.nombre}>
          {m.nombre} <span className="font-medium">{formatearPesos(m.total)}</span>
        </div>
      ))}
    </div>
  );
}

export function PantallaCierres() {
  const sesion = useSesion();
  const parqueadero = useParqueadero();
  const documentos = useDocumentos(sesion);
  const turnos = useQuery({ queryKey: claveTurnos, queryFn: () => listarTurnos(), enabled: enEscritorio() });
  const [cerrando, setCerrando] = useState<FilaTurno | null>(null);

  const reimprimir = useMutation({
    mutationFn: async (t: FilaTurno) => {
      const p = parqueadero.data;
      if (!p) throw new Error("No se cargaron los datos del parqueadero");
      const r = await resumenTurno(t.id);
      return documentos.imprimir(
        p,
        `Copia del cierre ${t.consecutivo_cierre}`,
        await lineasCierre(p, t.id, r, { esCopia: true }),
        {
          tipo: "cierre",
          id: t.id,
          esCopia: true,
        },
      );
    },
  });

  const faltante = (turnos.data ?? []).reduce((s, t) => s + Math.min(0, t.diferencia ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl">
      <Encabezado
        titulo="Cierres de caja"
        descripcion={`Turnos de todos los cajeros. Faltantes acumulados en la lista: ${formatearPesos(-faltante)}.`}
      />
      <Guia>
        El cuadre es solo del efectivo del cajón: efectivo esperado = base + cobrado en efectivo (más o menos
        retiros, ingresos y gastos). La diferencia es efectivo contado menos efectivo esperado. Lo cobrado por
        otros medios de pago va aparte y no hace parte del cuadre. Si un cajero se fue sin cerrar su turno,
        ciérrelo con Cerrar e indique el efectivo que encontró en el cajón.
      </Guia>
      {(turnos.error ?? reimprimir.error) && (
        <Aviso tipo="error">{mensajeError(turnos.error ?? reimprimir.error)}</Aviso>
      )}
      <Tabla
        columnas={[
          "Cierre y cajero",
          "Turno",
          "Base",
          "Cobrado en efectivo",
          "Efectivo esperado",
          "Efectivo contado",
          "Diferencia",
          "Otros medios de pago",
          "",
        ]}
      >
        {turnos.data?.map((t) => (
          <tr key={t.id}>
            <Celda>
              <div className="whitespace-nowrap">
                {t.consecutivo_cierre ?? <Insignia tono="azul">Abierto</Insignia>}
              </div>
              <div className="text-xs text-slate-500">{t.cajero}</div>
              {t.cerrado_por_nombre && t.cerrado_por !== t.usuario_id && (
                <div className="text-xs text-slate-500">cerró {t.cerrado_por_nombre}</div>
              )}
            </Celda>
            <Celda className="whitespace-nowrap">
              <HorarioTurno abierto={t.abierto_en} cerrado={t.cerrado_en} />
            </Celda>
            <Celda className="whitespace-nowrap">{formatearPesos(t.base_inicial)}</Celda>
            <Celda className="whitespace-nowrap">{formatearPesos(t.cobrado_efectivo)}</Celda>
            <Celda className="whitespace-nowrap">
              {t.efectivo_esperado != null ? formatearPesos(t.efectivo_esperado) : "—"}
              <Ajustes turno={t} />
            </Celda>
            <Celda className="whitespace-nowrap">
              {t.efectivo_contado != null ? formatearPesos(t.efectivo_contado) : "—"}
            </Celda>
            <Celda className="whitespace-nowrap">
              <Diferencia valor={t.diferencia} />
              <PosibleConteoDeOtrosMedios turno={t} />
            </Celda>
            <Celda className="whitespace-nowrap">
              <OtrosMedios medios={t.otrosMedios} />
            </Celda>
            <Celda className="text-right whitespace-nowrap">
              {t.estado === "cerrado" ? (
                <Boton
                  variante="secundario"
                  onClick={() => reimprimir.mutate(t)}
                  disabled={reimprimir.isPending}
                >
                  Reimprimir
                </Boton>
              ) : (
                t.usuario_id !== sesion?.usuario_id && (
                  <Boton variante="secundario" onClick={() => setCerrando(t)}>
                    Cerrar
                  </Boton>
                )
              )}
            </Celda>
          </tr>
        ))}
        {turnos.data?.length === 0 && (
          <FilaVacia>
            Aún no hay turnos. Aparecen aquí cuando un cajero abre el suyo en Entradas y salidas.
          </FilaVacia>
        )}
      </Tabla>
      <div className="mt-6 max-w-md">
        <VistaDocumento doc={documentos.ultimo} ancho={parqueadero.data?.ancho_papel ?? 80} />
      </div>
      {cerrando && (
        <DialogoCerrarAjeno turno={cerrando} documentos={documentos} onCerrar={() => setCerrando(null)} />
      )}
    </div>
  );
}

/** El administrador cierra el turno que un cajero dejó abierto, contando el efectivo él mismo. */
function DialogoCerrarAjeno({
  turno,
  documentos,
  onCerrar,
}: {
  turno: FilaTurno;
  documentos: ReturnType<typeof useDocumentos>;
  onCerrar: () => void;
}) {
  const sesion = useSesion();
  const parqueadero = useParqueadero();
  const qc = useQueryClient();
  const refrescar = useRefrescarOperacion();
  const resumen = useQuery({ queryKey: ["resumen-turno", turno.id], queryFn: () => resumenTurno(turno.id) });
  const [texto, setTexto] = useState("");
  const contado = numeroDe(texto);
  const valido = contado != null && Number.isInteger(contado) && contado >= 0;

  const cerrar = useMutation({
    mutationFn: async () => {
      const t = await cerrarTurno(sesion, turno.id, contado ?? 0);
      const p = parqueadero.data;
      if (p) {
        const r = await resumenTurno(turno.id);
        await documentos
          .imprimir(p, `Cierre ${t.consecutivo_cierre}`, await lineasCierre(p, turno.id, r), {
            tipo: "cierre",
            id: turno.id,
          })
          .catch(() => null);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: claveTurnos });
      refrescar();
      onCerrar();
    },
  });

  return (
    <Dialogo titulo={`Cerrar el turno de ${turno.cajero}`} abierto onCerrar={onCerrar}>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (valido && !cerrar.isPending) cerrar.mutate();
        }}
      >
        <p className="mb-3 text-sm text-slate-600">
          Abierto el {formatearFechaHora(turno.abierto_en)}. Debería haber{" "}
          <strong>{resumen.data ? formatearPesos(resumen.data.efectivoEsperado) : "…"}</strong> en efectivo.
          {resumen.data && resumen.data.totalOtrosMedios > 0 && (
            <>
              {" "}
              Además se cobraron {formatearPesos(resumen.data.totalOtrosMedios)} por otros medios de pago, que
              no están en el cajón.
            </>
          )}
        </p>
        <Campo etiqueta="Efectivo contado">
          <EntradaPesos
            max={100_000_000}
            autoFocus
            valor={numeroDe(texto)}
            onCambio={(n) => setTexto(n == null ? "" : String(n))}
          />
        </Campo>
        {cerrar.error && <Aviso tipo="error">{mensajeError(cerrar.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={!valido || cerrar.isPending}>
            Cerrar e imprimir
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}
