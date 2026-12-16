/** Venta o renovación de una mensualidad, con su pago en el turno abierto. */
import { type FormEvent, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { ahoraIso } from "@/core/fechas";
import { type VentaForm, esquemaVenta } from "@/core/mensualidades/esquemas";
import { formatearFecha, inicioDelDia, periodoNuevo, ultimoDia } from "@/core/mensualidades/vigencia";
import { LARGO_PLACA, normalizarPlaca, validarPlaca, validarPlacaParaTipo } from "@/core/operacion/placas";
import {
  LARGO_DOCUMENTO,
  TIPOS_DOCUMENTO,
  TIPOS_DOCUMENTO_CORTO,
  type TipoDocumento,
  tiposDocumento,
  validarDocumento,
} from "@/core/validacion/colombia";
import {
  type DatosPlaca,
  type FilaMensualidad,
  type Mensualidad,
  datosPorPlaca,
  venderMensualidad,
} from "@/data/repositorios/mensualidades";
import type { Turno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useMediosPago, usePlanes } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Dialogo,
  Entrada,
  claseEntrada,
  erroresDe,
  mensajeError,
} from "@/ui/componentes";
import { EntradaDocumento, EntradaPesos, EntradaTelefono } from "@/ui/entradas";

export function DialogoVenta({
  turno,
  renovar,
  onCerrar,
  onVendida,
}: {
  turno: Turno;
  /** La mensualidad que se renueva; null para una venta nueva. */
  renovar: FilaMensualidad | null;
  onCerrar: () => void;
  onVendida: (m: Mensualidad) => void;
}) {
  const sesion = useSesion();
  const planes = usePlanes();
  const medios = useMediosPago();
  const activosMedios = (medios.data ?? [])
    .filter((m) => m.activo)
    .sort((a, b) => b.es_efectivo - a.es_efectivo);

  const [datos, setDatos] = useState<VentaForm>({
    placa: renovar?.placa ?? "",
    cliente_nombre: renovar?.cliente ?? "",
    cliente_tipo_documento: renovar?.tipo_documento ?? "CC",
    cliente_documento: renovar?.documento ?? "",
    cliente_telefono: renovar?.telefono ?? "",
    plan_id: renovar?.plan_id ?? "",
    medio_pago_id: "",
    recibido: null,
  });
  const [conocido, setConocido] = useState<DatosPlaca | null>(
    renovar
      ? {
          id: "",
          tipo_vehiculo_id: renovar.tipo_vehiculo_id,
          cliente_id: renovar.cliente_id,
          cliente_nombre: renovar.cliente,
          cliente_tipo_documento: renovar.tipo_documento,
          cliente_documento: renovar.documento,
          cliente_telefono: renovar.telefono,
          fin: renovar.fin,
        }
      : null,
  );
  const [intentado, setIntentado] = useState(false);
  const [recibidoEfectivo, setRecibidoEfectivo] = useState<number | null>(null);

  const tipoId = conocido?.tipo_vehiculo_id ?? null;
  const opciones = (planes.data ?? []).filter(
    // Solo planes activos: si el de la mensualidad anterior se desactivó, se elige otro.
    (p) => p.activo === 1 && (!tipoId || p.tipo_vehiculo_id === tipoId),
  );
  const plan =
    opciones.find((p) => p.id === datos.plan_id) ?? (opciones.length === 1 ? opciones[0] : undefined);
  const medioId = datos.medio_pago_id || activosMedios[0]?.id || "";
  const medio = activosMedios.find((m) => m.id === medioId);
  const recibido = medio?.es_efectivo ? recibidoEfectivo : null;
  const placaNormal = normalizarPlaca(String(datos.placa));
  // La placa debe tener la forma del tipo de vehículo del plan: un plan de moto pide placa de moto.
  // Solo para vehículos nuevos: uno ya registrado conserva su tipo.
  const errorPlacaPlan =
    plan && placaNormal && !conocido && !renovar
      ? validarPlacaParaTipo(placaNormal, plan.tipo_vehiculo)
      : null;
  const periodo = plan ? periodoNuevo(ahoraIso(), plan.dias, conocido?.fin ?? null) : null;

  /** Al salir del campo de la placa se traen los datos que ya se conocen del cliente. */
  async function buscarPlaca() {
    const placa = normalizarPlaca(String(datos.placa));
    if (renovar || validarPlaca(placa)) return;
    const d = await datosPorPlaca(placa).catch(() => null);
    setConocido(d);
    if (d)
      setDatos((x) => ({
        ...x,
        cliente_nombre: x.cliente_nombre || d.cliente_nombre || "",
        ...(x.cliente_documento || !d.cliente_documento
          ? {}
          : {
              cliente_documento: d.cliente_documento,
              cliente_tipo_documento: d.cliente_tipo_documento ?? "CC",
            }),
        cliente_telefono: x.cliente_telefono || d.cliente_telefono || "",
      }));
  }

  const validacion = () =>
    esquemaVenta.safeParse({ ...datos, plan_id: plan?.id ?? "", medio_pago_id: medioId, recibido });
  // Después del primer intento de cobrar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(validacion()) : {};

  const vender = useMutation({
    mutationFn: async () => {
      if (!plan) throw new Error("Elija el plan");
      setIntentado(true);
      const r = validacion();
      if (!r.success) throw new Error("Revise los datos marcados");
      return venderMensualidad(sesion, turno.id, r.data, plan);
    },
    onSuccess: onVendida,
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!vender.isPending) vender.mutate();
  }

  const faltaEfectivo = recibido != null && plan != null && recibido < plan.valor;

  return (
    <Dialogo
      titulo={renovar ? `Renovar mensualidad de ${renovar.placa}` : "Vender mensualidad"}
      abierto
      onCerrar={onCerrar}
    >
      <form onSubmit={enviar}>
        <Campo etiqueta="Placa" error={errores.placa ?? errorPlacaPlan ?? undefined}>
          <Entrada
            className={`${claseEntrada} font-mono text-lg tracking-widest uppercase`}
            value={datos.placa}
            disabled={!!renovar}
            onChange={(e) => {
              setDatos((d) => ({ ...d, placa: e.target.value }));
              setConocido(null);
            }}
            onBlur={() => void buscarPlaca()}
            autoFocus={!renovar}
            maxLength={LARGO_PLACA + 2}
          />
        </Campo>
        <Campo etiqueta="Nombre del cliente" error={errores.cliente_nombre}>
          <Entrada
            className={claseEntrada}
            value={datos.cliente_nombre}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => setDatos((d) => ({ ...d, cliente_nombre: e.target.value }))}
          />
        </Campo>
        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <Campo etiqueta="Tipo de documento">
            <select
              className={claseEntrada}
              value={datos.cliente_tipo_documento}
              onChange={(e) =>
                setDatos((d) => ({
                  ...d,
                  cliente_tipo_documento: e.target.value as TipoDocumento,
                  cliente_documento: "",
                }))
              }
            >
              {tiposDocumento.map((t) => (
                <option key={t} value={t} title={TIPOS_DOCUMENTO[t]}>
                  {TIPOS_DOCUMENTO_CORTO[t]}
                </option>
              ))}
            </select>
          </Campo>
          {/* Con otro tipo de documento el campo empieza de nuevo, sin el aviso del anterior. */}
          <Campo
            key={datos.cliente_tipo_documento}
            etiqueta="Número (opcional)"
            error={errores.cliente_documento}
          >
            <EntradaDocumento
              largoMaximo={LARGO_DOCUMENTO[datos.cliente_tipo_documento]}
              conLetras={datos.cliente_tipo_documento === "PA"}
              validar={(v) => validarDocumento(datos.cliente_tipo_documento, v)}
              placeholder={datos.cliente_tipo_documento === "NIT" ? "900123456-8" : undefined}
              valor={datos.cliente_documento}
              onCambio={(v) => setDatos((d) => ({ ...d, cliente_documento: v }))}
            />
          </Campo>
          <Campo
            etiqueta="Teléfono (opcional)"
            error={errores.cliente_telefono}
            ayuda="Para avisarle cuando la mensualidad esté por vencer."
          >
            <EntradaTelefono
              valor={datos.cliente_telefono}
              onCambio={(v) => setDatos((d) => ({ ...d, cliente_telefono: v }))}
            />
          </Campo>
        </div>
        <Campo etiqueta="Plan" error={errores.plan_id}>
          <select
            className={claseEntrada}
            value={plan?.id ?? ""}
            onChange={(e) => setDatos((d) => ({ ...d, plan_id: e.target.value }))}
            autoFocus={!!renovar}
          >
            <option value="">Elija…</option>
            {opciones.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} ({p.tipo_vehiculo}, {p.dias} días) {formatearPesos(p.valor)}
              </option>
            ))}
          </select>
        </Campo>
        {opciones.length === 0 && (
          <p className="mb-3 text-sm text-amber-800">
            No hay planes activos{tipoId ? " para este tipo de vehículo" : ""}. El administrador los crea en
            Configuración, Planes de mensualidad.
          </p>
        )}
        {periodo && (
          <p className="mb-3 rounded bg-slate-50 p-2 text-sm">
            Del <strong>{formatearFecha(periodo.inicio)}</strong> al <strong>{ultimoDia(periodo.fin)}</strong>
            {conocido?.fin && periodo.inicio === inicioDelDia(conocido.fin)
              ? " (sigue a la mensualidad vigente)"
              : ""}
          </p>
        )}

        <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Medio de pago">
          {activosMedios.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={medioId === m.id}
              onClick={() => setDatos((d) => ({ ...d, medio_pago_id: m.id }))}
              className={`rounded border px-3 py-1.5 text-sm ${
                medioId === m.id
                  ? "border-marca bg-blue-50 font-semibold text-marca"
                  : "border-slate-300 bg-white hover:bg-slate-100"
              }`}
            >
              {m.nombre}
            </button>
          ))}
        </div>
        {medio?.es_efectivo ? (
          <Campo etiqueta="Recibido (opcional, para calcular el cambio)" error={errores.recibido}>
            <EntradaPesos max={100_000_000} valor={recibidoEfectivo} onCambio={setRecibidoEfectivo} />
          </Campo>
        ) : null}
        {plan && recibido != null && Number.isInteger(recibido) && (
          <p className={`mb-2 font-semibold ${faltaEfectivo ? "text-red-700" : "text-green-800"}`}>
            {faltaEfectivo
              ? `Faltan ${formatearPesos(plan.valor - recibido)}`
              : `Cambio: ${formatearPesos(recibido - plan.valor)}`}
          </p>
        )}

        {vender.error && <Aviso tipo="error">{mensajeError(vender.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={!plan || faltaEfectivo || !!errorPlacaPlan || vender.isPending}>
            {plan ? `Cobrar ${formatearPesos(plan.valor)}` : "Cobrar"}
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}
