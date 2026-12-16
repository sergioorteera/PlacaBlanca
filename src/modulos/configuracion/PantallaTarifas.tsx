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
  EntradaHora,
  Guia,
  Insignia,
  Tarjeta,
  claseEntrada,
  erroresDe,
  mensajeError,
} from "@/ui/componentes";
import { EntradaEntero, EntradaPesos } from "@/ui/entradas";

const claveTarifas = ["tarifas"] as const;

export function PantallaTarifas() {
  const tipos = useTiposVehiculo();
  const tarifas = useQuery({ queryKey: claveTarifas, queryFn: listarTarifas });
  const [nueva, setNueva] = useState<{ tipo: TipoVehiculo; base: Tarifa | null } | null>(null);
  const [historial, setHistorial] = useState<string | null>(null);

  return (
    <div className="mx-auto max-w-4xl">
      <Encabezado
        titulo="Tarifas"
        descripcion="Cuánto se cobra a cada tipo de vehículo por el tiempo que estuvo dentro."
      />
      <Guia>
        Cada tipo de vehículo tiene una tarifa con la que se calcula el cobro al dar salida. Si un tipo no
        tiene tarifa, sus vehículos pueden entrar pero no se les puede cobrar. Use Cambiar tarifa para subir o
        bajar precios: la tarifa anterior se guarda y los cobros ya hechos no cambian.
      </Guia>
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
  const [intentado, setIntentado] = useState(false);
  const publicar = useMutation({
    mutationFn: (t: TarifaForm) => publicarTarifa(sesion, t),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claveTarifas });
      onCerrar();
    },
  });

  const poner = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setB((x) => ({ ...x, [k]: v }));
  const pesos = (k: "valor_minuto" | "valor_hora" | "valor_fraccion" | "valor_plena" | "cobro_minimo") => ({
    valor: b[k],
    onCambio: (n: number | null) => poner(k, n ?? 0),
  });

  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaTarifa.safeParse({ ...b, vigente_desde: ahoraIso() })) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaTarifa.safeParse({ ...b, vigente_desde: ahoraIso() });
    if (r.success) publicar.mutate(r.data);
  };

  return (
    <Dialogo titulo={`Tarifa para ${tipo.nombre}`} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo
          etiqueta="Modalidad"
          ayuda={
            b.modalidad === "minuto"
              ? "Se cobra cada minuto que el vehículo estuvo dentro."
              : b.modalidad === "hora_fraccion"
                ? "Se cobra la primera hora completa y después cada fracción de tiempo que empiece."
                : "Un valor fijo por cada bloque de 12 o 24 horas, como una tarifa por día."
          }
        >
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
            <EntradaPesos {...pesos("valor_minuto")} autoFocus />
          </Campo>
        )}
        {b.modalidad === "hora_fraccion" && (
          <div className="grid grid-cols-3 gap-3">
            <Campo etiqueta="Primera hora" error={errores.valor_hora}>
              <EntradaPesos {...pesos("valor_hora")} autoFocus />
            </Campo>
            <Campo
              etiqueta="Fracción (min)"
              error={errores.minutos_fraccion}
              ayuda="Después de la primera hora, cada cuántos minutos se cobra otra fracción."
            >
              <EntradaEntero
                max={60}
                sufijo="min"
                valor={b.minutos_fraccion}
                onCambio={(n) => poner("minutos_fraccion", n ?? 0)}
              />
            </Campo>
            <Campo etiqueta="Valor fracción" error={errores.valor_fraccion}>
              <EntradaPesos {...pesos("valor_fraccion")} />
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
              <EntradaPesos {...pesos("valor_plena")} autoFocus />
            </Campo>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Campo
            etiqueta="Minutos de gracia"
            error={errores.minutos_gracia}
            ayuda="Si sale antes de estos minutos no paga."
          >
            <EntradaEntero
              max={60}
              sufijo="min"
              valor={b.minutos_gracia}
              onCambio={(n) => poner("minutos_gracia", n ?? 0)}
            />
          </Campo>
          <Campo
            etiqueta="Cobro mínimo"
            error={errores.cobro_minimo}
            ayuda="Lo menos que paga quien pasa la gracia."
          >
            <EntradaPesos {...pesos("cobro_minimo")} />
          </Campo>
          <Campo
            etiqueta="Tope por día"
            error={errores.tope_dia}
            ayuda="Lo máximo por cada 24 horas. Vacío: sin tope."
          >
            <EntradaPesos placeholder="Sin tope" valor={b.tope_dia} onCambio={(n) => poner("tope_dia", n)} />
          </Campo>
        </div>

        <Casilla
          etiqueta="Cobrar distinto en la noche"
          marcada={b.nocturna}
          onCambio={(v) => poner("nocturna", v)}
        />
        {b.nocturna && (
          <div className="grid grid-cols-3 gap-3">
            <Campo
              etiqueta="Valor nocturno"
              error={errores.valor_nocturno}
              ayuda="Lo máximo por cada noche. Solo se aplica si le sale más barato al cliente."
            >
              <EntradaPesos valor={b.valor_nocturno} onCambio={(n) => poner("valor_nocturno", n)} />
            </Campo>
            <Campo etiqueta="Desde" error={errores.hora_inicio_nocturno}>
              <EntradaHora
                valor={b.hora_inicio_nocturno ?? ""}
                onCambio={(v) => poner("hora_inicio_nocturno", v || null)}
              />
            </Campo>
            <Campo etiqueta="Hasta" error={errores.hora_fin_nocturno}>
              <EntradaHora
                valor={b.hora_fin_nocturno ?? ""}
                onCambio={(v) => poner("hora_fin_nocturno", v || null)}
              />
            </Campo>
          </div>
        )}

        <Campo
          etiqueta="Redondeo del valor a cobrar"
          ayuda="El valor se sube al múltiplo elegido para no manejar monedas pequeñas."
        >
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
