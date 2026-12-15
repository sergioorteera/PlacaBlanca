import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  NOMBRE_MODALIDAD,
  type TarifaForm,
  esquemaTarifa,
  resumenTarifa,
} from "@/core/configuracion/esquemas";
import { formatearPesos } from "@/core/dinero";
import { ahoraIso, formatearFechaHora } from "@/core/fechas";
import { type Tarifa, listarTarifas, publicarTarifa } from "@/data/repositorios/tarifas";
import type { TipoVehiculo } from "@/data/repositorios/catalogos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useTiposVehiculo } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Casilla,
  Dialogo,
  Encabezado,
  Insignia,
  Tarjeta,
  claseEntrada,
  erroresPorCampo,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";

const claveTarifas = ["tarifas"] as const;

export function PantallaTarifas() {
  const tipos = useTiposVehiculo();
  const tarifas = useQuery({ queryKey: claveTarifas, queryFn: listarTarifas });
  const [nueva, setNueva] = useState<{ tipo: TipoVehiculo; base: Tarifa | null } | null>(null);
  const [historial, setHistorial] = useState<string | null>(null);

  return (
    <div className="max-w-4xl">
      <Encabezado
        titulo="Tarifas"
        descripcion="Cambiar un precio crea una tarifa nueva; los cobros anteriores conservan la suya"
      />
      {tarifas.error && <Aviso tipo="error">{mensajeError(tarifas.error)}</Aviso>}
      {tipos.data
        ?.filter((t) => t.activo)
        .map((tipo) => {
          const delTipo = tarifas.data?.filter((t) => t.tipo_vehiculo_id === tipo.id) ?? [];
          const vigente = delTipo.find((t) => t.vigente_hasta === null) ?? null;
          const anteriores = delTipo.filter((t) => t !== vigente);
          return (
            <Tarjeta key={tipo.id} titulo={tipo.nombre}>
              {vigente ? (
                <DetalleTarifa t={vigente} />
              ) : (
                <p className="text-sm text-amber-700">
                  Sin tarifa. No se podrá cobrar este tipo de vehículo.
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <Boton onClick={() => setNueva({ tipo, base: vigente })}>
                  {vigente ? "Cambiar tarifa" : "Definir tarifa"}
                </Boton>
                {anteriores.length > 0 && (
                  <Boton
                    variante="secundario"
                    onClick={() => setHistorial(historial === tipo.id ? null : tipo.id)}
                  >
                    {historial === tipo.id ? "Ocultar anteriores" : `Ver anteriores (${anteriores.length})`}
                  </Boton>
                )}
              </div>
              {historial === tipo.id && (
                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                  {anteriores.map((t) => (
                    <li key={t.id}>
                      {formatearFechaHora(t.vigente_desde)} a{" "}
                      {t.vigente_hasta && formatearFechaHora(t.vigente_hasta)}:{" "}
                      {resumenTarifa(t, formatearPesos)}
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          );
        })}
      {nueva && <DialogoTarifa tipo={nueva.tipo} base={nueva.base} onCerrar={() => setNueva(null)} />}
    </div>
  );
}

function DetalleTarifa({ t }: { t: Tarifa }) {
  const filas: [string, string][] = [
    ["Modalidad", NOMBRE_MODALIDAD[t.modalidad]],
    ["Valor", resumenTarifa(t, formatearPesos)],
    ["Minutos de gracia", t.minutos_gracia ? `${t.minutos_gracia} min sin cobro` : "Sin gracia"],
    ["Cobro mínimo", t.cobro_minimo ? formatearPesos(t.cobro_minimo) : "Sin mínimo"],
    ["Tope por día", t.tope_dia != null ? formatearPesos(t.tope_dia) : "Sin tope"],
    [
      "Franja nocturna",
      t.valor_nocturno != null
        ? `${formatearPesos(t.valor_nocturno)} de ${t.hora_inicio_nocturno} a ${t.hora_fin_nocturno}`
        : "No aplica",
    ],
    ["Redondeo", t.redondeo === 1 ? "Sin redondeo" : `Al múltiplo de ${formatearPesos(t.redondeo)}`],
  ];
  return (
    <>
      <div className="mb-2">
        <Insignia tono="verde">Vigente desde {formatearFechaHora(t.vigente_desde)}</Insignia>
      </div>
      <dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">
        {filas.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

type Borrador = Omit<TarifaForm, "vigente_desde">;

function borradorDesde(tipoId: string, t: Tarifa | null): Borrador {
  return {
    tipo_vehiculo_id: tipoId,
    modalidad: t?.modalidad ?? "hora_fraccion",
    valor_minuto: t?.valor_minuto ?? 0,
    valor_hora: t?.valor_hora ?? 0,
    minutos_fraccion: t?.minutos_fraccion ?? 15,
    valor_fraccion: t?.valor_fraccion ?? 0,
    horas_plena: t?.horas_plena ?? 24,
    valor_plena: t?.valor_plena ?? 0,
    minutos_gracia: t?.minutos_gracia ?? 0,
    cobro_minimo: t?.cobro_minimo ?? 0,
    tope_dia: t?.tope_dia ?? null,
    nocturna: t?.valor_nocturno != null,
    valor_nocturno: t?.valor_nocturno ?? null,
    hora_inicio_nocturno: t?.hora_inicio_nocturno ?? null,
    hora_fin_nocturno: t?.hora_fin_nocturno ?? null,
    redondeo: t?.redondeo ?? 50,
  };
}

function DialogoTarifa({
  tipo,
  base,
  onCerrar,
}: {
  tipo: TipoVehiculo;
  base: Tarifa | null;
  onCerrar: () => void;
}) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [b, setB] = useState<Borrador>(() => borradorDesde(tipo.id, base));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const publicar = useMutation({
    mutationFn: (t: TarifaForm) => publicarTarifa(sesion, t),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claveTarifas });
      onCerrar();
    },
  });

  const poner = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setB((x) => ({ ...x, [k]: v }));
  const pesos = (k: "valor_minuto" | "valor_hora" | "valor_fraccion" | "valor_plena" | "cobro_minimo") => ({
    type: "number",
    min: 0,
    className: claseEntrada,
    value: b[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => poner(k, numeroDe(e.target.value) ?? 0),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaTarifa.safeParse({ ...b, vigente_desde: ahoraIso() });
    setErrores(r.success ? {} : erroresPorCampo(r.error.issues));
    if (r.success) publicar.mutate(r.data);
  };

  return (
    <Dialogo titulo={`Tarifa para ${tipo.nombre}`} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Modalidad">
          <select
            className={claseEntrada}
            value={b.modalidad}
            onChange={(e) => poner("modalidad", e.target.value as Borrador["modalidad"])}
          >
            {Object.entries(NOMBRE_MODALIDAD).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </Campo>

        {b.modalidad === "minuto" && (
          <Campo etiqueta="Valor por minuto" error={errores.valor_minuto}>
            <input {...pesos("valor_minuto")} autoFocus />
          </Campo>
        )}
        {b.modalidad === "hora_fraccion" && (
          <div className="grid grid-cols-3 gap-3">
            <Campo etiqueta="Primera hora" error={errores.valor_hora}>
              <input {...pesos("valor_hora")} autoFocus />
            </Campo>
            <Campo etiqueta="Fracción (min)" error={errores.minutos_fraccion}>
              <input
                type="number"
                min={1}
                max={60}
                className={claseEntrada}
                value={b.minutos_fraccion}
                onChange={(e) => poner("minutos_fraccion", numeroDe(e.target.value) ?? 0)}
              />
            </Campo>
            <Campo etiqueta="Valor fracción" error={errores.valor_fraccion}>
              <input {...pesos("valor_fraccion")} />
            </Campo>
          </div>
        )}
        {b.modalidad === "plena" && (
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Bloque">
              <select
                className={claseEntrada}
                value={b.horas_plena}
                onChange={(e) => poner("horas_plena", Number(e.target.value) as 12 | 24)}
              >
                <option value={12}>12 horas</option>
                <option value={24}>24 horas</option>
              </select>
            </Campo>
            <Campo etiqueta="Valor del bloque" error={errores.valor_plena}>
              <input {...pesos("valor_plena")} autoFocus />
            </Campo>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Campo etiqueta="Minutos de gracia" error={errores.minutos_gracia}>
            <input
              type="number"
              min={0}
              className={claseEntrada}
              value={b.minutos_gracia}
              onChange={(e) => poner("minutos_gracia", numeroDe(e.target.value) ?? 0)}
            />
          </Campo>
          <Campo etiqueta="Cobro mínimo" error={errores.cobro_minimo}>
            <input {...pesos("cobro_minimo")} />
          </Campo>
          <Campo etiqueta="Tope por día" error={errores.tope_dia}>
            <input
              type="number"
              min={0}
              placeholder="Sin tope"
              className={claseEntrada}
              value={b.tope_dia ?? ""}
              onChange={(e) => poner("tope_dia", numeroDe(e.target.value))}
            />
          </Campo>
        </div>

        <Casilla
          etiqueta="Cobrar distinto en la noche"
          marcada={b.nocturna}
          onCambio={(v) => poner("nocturna", v)}
        />
        {b.nocturna && (
          <div className="grid grid-cols-3 gap-3">
            <Campo etiqueta="Valor nocturno" error={errores.valor_nocturno}>
              <input
                type="number"
                min={0}
                className={claseEntrada}
                value={b.valor_nocturno ?? ""}
                onChange={(e) => poner("valor_nocturno", numeroDe(e.target.value))}
              />
            </Campo>
            <Campo etiqueta="Desde" error={errores.hora_inicio_nocturno}>
              <input
                type="time"
                className={claseEntrada}
                value={b.hora_inicio_nocturno ?? ""}
                onChange={(e) => poner("hora_inicio_nocturno", e.target.value || null)}
              />
            </Campo>
            <Campo etiqueta="Hasta" error={errores.hora_fin_nocturno}>
              <input
                type="time"
                className={claseEntrada}
                value={b.hora_fin_nocturno ?? ""}
                onChange={(e) => poner("hora_fin_nocturno", e.target.value || null)}
              />
            </Campo>
          </div>
        )}

        <Campo etiqueta="Redondeo del valor a cobrar">
          <select
            className={claseEntrada}
            value={b.redondeo}
            onChange={(e) => poner("redondeo", Number(e.target.value) as 1 | 50 | 100)}
          >
            <option value={50}>Al múltiplo de $ 50</option>
            <option value={100}>Al múltiplo de $ 100</option>
            <option value={1}>Sin redondeo</option>
          </select>
        </Campo>

        <p className="text-xs text-slate-500">
          La tarifa nueva aplica desde ahora. Los cobros ya hechos conservan la tarifa con la que se cobraron.
        </p>
        {publicar.error && <Aviso tipo="error">{mensajeError(publicar.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={publicar.isPending}>
            Publicar tarifa
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}
