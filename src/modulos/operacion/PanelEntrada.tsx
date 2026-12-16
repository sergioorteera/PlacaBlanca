import { type FormEvent, type RefObject, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  clasePorTipo,
  formaPlaca,
  normalizarPlaca,
  validarPlaca,
  validarPlacaParaTipo,
} from "@/core/operacion/placas";
import { enEscritorio } from "@/data/plataforma/nativo";
import { registrarEntrada, tipoConocido } from "@/data/repositorios/estadias";
import { listarTarifas } from "@/data/repositorios/tarifas";
import type { Parqueadero } from "@/data/repositorios/parqueadero";
import type { Turno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useOcupacion, useTiposVehiculo } from "@/modulos/parqueadero/consultas";
import { Aviso, Boton, Tarjeta, mensajeError } from "@/ui/componentes";
import { useRefrescarOperacion } from "./consultas";
import { lineasTiquete, type useDocumentos } from "./documentos";

export const claseEntradaPlaca =
  "w-full rounded border-2 border-slate-300 px-3 py-2 font-mono text-2xl tracking-widest uppercase placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:normal-case focus:border-marca focus:outline-none";

export function PanelEntrada({
  turno,
  parqueadero,
  documentos,
  refEntrada,
}: {
  turno: Turno;
  parqueadero: Parqueadero | undefined;
  documentos: ReturnType<typeof useDocumentos>;
  refEntrada: RefObject<HTMLInputElement | null>;
}) {
  const sesion = useSesion();
  const tipos = useTiposVehiculo();
  const ocupacion = useOcupacion();
  const refrescar = useRefrescarOperacion();
  const [texto, setTexto] = useState("");
  const [tipoElegido, setTipoElegido] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ tipo: "exito" | "error"; texto: string } | null>(null);

  const placa = normalizarPlaca(texto);
  const error = validarPlaca(placa);
  const activos = tipos.data?.filter((t) => t.activo) ?? [];

  // Sugerencia de tipo: el que ya se conoce para la placa, o el que indica su forma.
  const conocido = useQuery({
    queryKey: ["tipo-conocido", placa],
    queryFn: () => tipoConocido(placa),
    enabled: enEscritorio() && !error,
    staleTime: 60_000,
  });
  const forma = formaPlaca(placa);
  const porForma = forma ? activos.find((t) => clasePorTipo(t.nombre) === forma)?.id : undefined;
  // El tipo con que entró antes sirve si la placa tiene su forma (un dato viejo podría no tenerla).
  const sirve = (id: string | null | undefined) => {
    const t = activos.find((x) => x.id === id);
    return t && !validarPlacaParaTipo(placa, t.nombre) ? t.id : undefined;
  };
  const sugerido = sirve(conocido.data) ?? porForma ?? activos.find((t) => sirve(t.id))?.id;
  const tipoId = tipoElegido ?? sugerido ?? activos[0]?.id ?? null;

  const registrar = useMutation({
    mutationFn: async () => {
      // Si el cajero no eligió el tipo, se espera la consulta del tipo conocido: con Enter
      // rápido podría no haber llegado todavía.
      const tipo =
        tipoElegido ??
        sirve(await tipoConocido(placa)) ??
        porForma ??
        activos.find((t) => sirve(t.id))?.id ??
        null;
      if (!tipo) throw new Error("Configure los tipos de vehículo");
      const e = await registrarEntrada(sesion, turno.id, { placa, tipo_vehiculo_id: tipo });
      let problema: string | null = null;
      if (parqueadero) {
        const lineas = await lineasTiquete(parqueadero, e);
        problema = await documentos.imprimir(parqueadero, `Tiquete ${e.consecutivo}`, lineas, {
          tipo: "tiquete",
          id: e.id,
        });
      }
      return { e, problema };
    },
    onSuccess: ({ e, problema }) => {
      setResultado({
        tipo: "exito",
        texto:
          `Entrada de ${e.placa} registrada con el tiquete ${e.consecutivo}.` +
          (problema ? ` El tiquete no se imprimió: ${problema}.` : ""),
      });
      setTexto("");
      setTipoElegido(null);
      refrescar();
      refEntrada.current?.focus();
    },
    onError: (e) => setResultado({ tipo: "error", texto: mensajeError(e) }),
  });

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (!error && !errorTipo && tipoId && !registrar.isPending) registrar.mutate();
  }

  const disponibles = (id: string) => {
    const o = ocupacion.data?.find((x) => x.tipo_vehiculo_id === id);
    return o && o.cupos > 0 ? o.disponibles : null;
  };
  // Sin tarifa la entrada se puede registrar, pero la salida no se podrá cobrar: se avisa ya.
  const tarifas = useQuery({ queryKey: ["tarifas"], queryFn: listarTarifas, enabled: enEscritorio() });
  const tipoSinTarifa =
    tipoId != null &&
    tarifas.data != null &&
    !tarifas.data.some((t) => t.tipo_vehiculo_id === tipoId && !t.vigente_hasta);
  const nombreTipo = activos.find((t) => t.id === tipoId)?.nombre ?? "Este tipo";
  const errorTipo = !error && tipoId ? validarPlacaParaTipo(placa, nombreTipo) : null;
  const sinCupo = tipoId != null && (disponibles(tipoId) ?? 1) <= 0;

  return (
    <Tarjeta titulo="Entrada (F2)">
      <form onSubmit={enviar}>
        <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="placa-entrada">
          Placa
        </label>
        <input
          id="placa-entrada"
          ref={refEntrada}
          className={claseEntradaPlaca}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setTipoElegido(null);
            setResultado(null);
          }}
          placeholder="ABC123"
          autoComplete="off"
          autoFocus
          maxLength={12}
        />
        {texto && error && <p className="mt-1 text-sm text-red-700">{error}</p>}

        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de vehículo">
          {activos.map((t) => {
            const d = disponibles(t.id);
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tipoId === t.id}
                onClick={() => setTipoElegido(t.id)}
                className={`rounded border px-3 py-2 text-sm ${
                  tipoId === t.id
                    ? "border-marca bg-blue-50 font-semibold text-marca"
                    : "border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                {t.nombre}
                {d != null && <span className="ml-1 text-xs text-slate-500">({d} libres)</span>}
              </button>
            );
          })}
        </div>
        {errorTipo && <p className="mt-2 text-sm text-red-700">{errorTipo}</p>}
        {texto.trim() !== "" && tipoSinTarifa && (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {nombreTipo} no tiene tarifa: la salida no se podrá cobrar hasta que el administrador la cree en
            Configuración, Tarifas.
          </p>
        )}
        {sinCupo && (
          <Aviso tipo="error">
            No quedan cupos libres para este tipo. Puede registrar la entrada de todas formas.
          </Aviso>
        )}

        <Boton
          type="submit"
          className="mt-4 w-full py-3 text-base"
          disabled={!!error || !!errorTipo || !tipoId || registrar.isPending}
        >
          Registrar entrada
        </Boton>
      </form>
      {resultado && <Aviso tipo={resultado.tipo}>{resultado.texto}</Aviso>}
    </Tarjeta>
  );
}
