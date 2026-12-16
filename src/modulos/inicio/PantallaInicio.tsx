import { Link } from "@tanstack/react-router";
import { formatearPesos } from "@/core/dinero";
import { ahoraIso } from "@/core/fechas";
import { diasRestantes, estadoMensualidad, ultimoDia } from "@/core/mensualidades/vigencia";
import { puede } from "@/core/permisos";
import { enEscritorio } from "@/data/plataforma/nativo";
import { useSesion } from "@/modulos/acceso/sesion";
import { useResumenTurno, useTurnoAbierto } from "@/modulos/operacion/consultas";
import {
  useEstadoBase,
  useMensualidades,
  useOcupacion,
  useParqueadero,
} from "@/modulos/parqueadero/consultas";
import { Aviso, Guia, Placa, Tarjeta, mensajeError } from "@/ui/componentes";

const claseAccion =
  "inline-block rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900";

/** Cuántos vehículos hay de cada tipo y cuántos cupos quedan. */
function Ocupacion({ configura }: { configura: boolean }) {
  const ocupacion = useOcupacion();
  const total = (ocupacion.data ?? []).reduce((s, o) => s + o.ocupados, 0);
  return (
    <section aria-label="Ocupación" className="rounded-[10px] border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-bold">Ocupación</h2>
        <span className="text-sm text-slate-500">
          <span className="font-placa text-2xl font-bold text-slate-900">{total}</span>{" "}
          {total === 1 ? "vehículo dentro" : "vehículos dentro"}
        </span>
      </div>
      {ocupacion.error && <Aviso tipo="error">{mensajeError(ocupacion.error)}</Aviso>}
      <ul className="space-y-4">
        {ocupacion.data?.map((o) => {
          const conLimite = o.cupos > 0;
          const libres = Math.max(0, o.disponibles);
          const uso = conLimite ? Math.min(1, o.ocupados / o.cupos) : 0;
          const color = uso >= 1 ? "bg-red-700" : uso >= 0.85 ? "bg-amber-500" : "bg-green-700";
          return (
            <li key={o.tipo_vehiculo_id}>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-semibold">{o.nombre}</span>
                <span className="text-slate-600">
                  {conLimite ? (
                    <>
                      <span className="font-semibold text-slate-900">{o.ocupados}</span> de {o.cupos},{" "}
                      {libres === 0 ? (
                        <span className="font-semibold text-red-700">sin cupo</span>
                      ) : (
                        `${libres} ${libres === 1 ? "libre" : "libres"}`
                      )}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-slate-900">{o.ocupados}</span> dentro, sin límite de
                      cupos
                    </>
                  )}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                {conLimite && (
                  <div className={`h-full rounded-full ${color}`} style={{ width: `${uso * 100}%` }} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {configura && (
        <p className="mt-4 text-xs text-slate-500">
          Los cupos se cambian en Configuración, Vehículos y cupos.
        </p>
      )}
    </section>
  );
}

/** El turno del usuario: lo que lleva recaudado o la invitación a abrirlo. */
function MiTurno() {
  const turno = useTurnoAbierto();
  const resumen = useResumenTurno(turno.data?.id);
  if (turno.isPending) return null;
  if (!turno.data) {
    return (
      <section aria-label="Mi turno" className="rounded-[10px] border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold">Mi turno</h2>
        <p className="mb-4 text-sm text-slate-600">
          No tiene un turno abierto. Ábralo con el efectivo que hay en el cajón para registrar entradas y
          salidas.
        </p>
        <Link to="/operacion" className={claseAccion}>
          Abrir turno
        </Link>
      </section>
    );
  }
  const r = resumen.data;
  return (
    <section aria-label="Mi turno" className="rounded-[10px] border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-bold">Mi turno</h2>
        <Link to="/operacion/turno" className="text-sm font-semibold text-slate-700 underline">
          Ver detalle y cerrar
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        <div className="col-span-2">
          <dt className="text-sm text-slate-500">Recaudado</dt>
          <dd className="font-placa text-[2.5rem] leading-none font-bold">{formatearPesos(r?.total ?? 0)}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Entradas</dt>
          <dd className="text-xl font-bold">{r?.entradas ?? 0}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Salidas</dt>
          <dd className="text-xl font-bold">{r?.salidas ?? 0}</dd>
        </div>
        <div className="col-span-2 border-t border-slate-100 pt-3">
          <dt className="text-sm text-slate-500">Efectivo que debe haber en caja</dt>
          <dd className="text-xl font-bold">
            {formatearPesos(r?.efectivoEsperado ?? turno.data.base_inicial)}
          </dd>
        </div>
      </dl>
      <Link to="/operacion" className={`${claseAccion} mt-5`}>
        Ir a entradas y salidas
      </Link>
    </section>
  );
}

/** Mensualidades que vencen pronto, para llamar al cliente a tiempo. */
function MensualidadesPorVencer() {
  const mensualidades = useMensualidades();
  const ahora = ahoraIso();
  const porVencer = (mensualidades.data ?? []).filter(
    (m) => estadoMensualidad({ ...m, inicio: m.cubierta_desde ?? m.inicio }, ahora) === "por_vencer",
  );
  if (porVencer.length === 0) return null;
  return (
    <Tarjeta titulo={`Mensualidades por vencer: ${porVencer.length}`}>
      <ul className="divide-y divide-slate-100 text-sm">
        {porVencer.slice(0, 8).map((m) => {
          const dias = diasRestantes(m.fin, ahora);
          return (
            <li key={m.id} className="flex items-center justify-between gap-4 py-2">
              <span className="flex items-center gap-3">
                <Placa placa={m.placa} />
                <span>
                  {m.cliente}
                  {m.telefono && <span className="block text-xs text-slate-500">{m.telefono}</span>}
                </span>
              </span>
              <span className="text-right text-amber-800">
                Vence el {ultimoDia(m.fin)}
                <span className="block text-xs">
                  {dias === 0 ? "hoy" : `en ${dias} ${dias === 1 ? "día" : "días"}`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <Link to="/mensualidades" className="mt-3 inline-block text-sm font-semibold text-slate-700 underline">
        Ver mensualidades
      </Link>
    </Tarjeta>
  );
}

/** Datos para soporte técnico: dónde está la base y qué versión tiene. */
function InformacionTecnica() {
  const estado = useEstadoBase();
  return (
    <details className="text-sm text-slate-500">
      <summary className="cursor-pointer select-none hover:text-slate-800">
        Información para soporte técnico
      </summary>
      {estado.error && <Aviso tipo="error">{mensajeError(estado.error)}</Aviso>}
      {estado.data && (
        <dl className="mt-2 grid grid-cols-[12rem_1fr] gap-y-1">
          <dt>Archivo de la base</dt>
          <dd className="font-mono break-all text-slate-700">{estado.data.ruta}</dd>
          <dt>Versión de SQLite</dt>
          <dd className="text-slate-700">{estado.data.version_sqlite}</dd>
          <dt>Migraciones aplicadas</dt>
          <dd className="text-slate-700">{estado.data.migraciones.join(", ")}</dd>
        </dl>
      )}
    </details>
  );
}

export function PantallaInicio() {
  const sesion = useSesion();
  const parqueadero = useParqueadero();
  const opera = puede(sesion, "operar");
  const nombre = sesion?.nombre.split(" ")[0];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-[1.625rem] leading-tight font-bold tracking-tight">
          {nombre ? `Hola, ${nombre}` : (parqueadero.data?.nombre ?? "PlacaBlanca")}
        </h1>
        <p className="mt-1 text-sm text-slate-500">Así está el parqueadero en este momento.</p>
      </div>

      {opera ? (
        <Guia>
          Para recibir vehículos abra su turno y vaya a Entradas y salidas. Desde cualquier pantalla, F2 lleva
          a registrar una entrada y F4 a dar salida y cobrar. Al terminar su jornada cierre el turno en Turno
          y cierre.
        </Guia>
      ) : (
        <Guia>
          Aquí ve la ocupación del parqueadero. Use el menú de la izquierda para revisar la caja, los reportes
          y la configuración.
        </Guia>
      )}

      <div className={`grid items-start gap-5 ${opera ? "lg:grid-cols-[minmax(0,1fr)_22rem]" : ""}`}>
        <div className="space-y-5">
          <Ocupacion configura={puede(sesion, "configurar")} />
          {enEscritorio() && <MensualidadesPorVencer />}
        </div>
        {opera && <MiTurno />}
      </div>

      <div className="mt-8">
        <InformacionTecnica />
      </div>
    </div>
  );
}
