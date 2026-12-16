import { useEffect, useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { NOMBRE_ROL, puede } from "@/core/permisos";
import { enEscritorio, nativo } from "@/data/plataforma/nativo";
import { DialogoCambiarClave } from "@/modulos/acceso/DialogoCambiarClave";
import { useCerrarSesion, useSesion } from "@/modulos/acceso/sesion";
import { useAhora, useTurnoAbierto } from "@/modulos/operacion/consultas";
import { pedirFoco } from "@/modulos/operacion/foco";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import { Tecla, useGuias } from "@/ui/componentes";
import { MODULOS } from "./modulos";

/** Estructura fija de la ventana: menú lateral según el rol, barra de estado y área de trabajo. */
export function Marco() {
  const sesion = useSesion();
  const navegar = useNavigate();
  const ruta = useRouterState({ select: (s) => s.location.pathname });
  const opera = puede(sesion, "operar");
  const usuarioId = sesion?.usuario_id;
  // Copia de seguridad del día al iniciar sesión (Rust no hace nada si ya hay una reciente).
  // Si la copia no llegó a la carpeta adicional (la USB no está conectada), se avisa.
  const [avisoCopia, setAvisoCopia] = useState<string | null>(null);
  useEffect(() => {
    if (!usuarioId || !enEscritorio()) return;
    nativo
      .copiaAutomatica()
      .then((r) =>
        setAvisoCopia(
          r?.aviso ? `La copia de seguridad del día no quedó fuera de este equipo: ${r.aviso}` : null,
        ),
      )
      .catch((e: unknown) =>
        setAvisoCopia(
          `No se pudo hacer la copia de seguridad del día: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
  }, [usuarioId]);

  // F2 y F4 llevan a la entrada o a la salida desde cualquier pantalla.
  useEffect(() => {
    if (!opera) return;
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key !== "F2" && e.key !== "F4") return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      pedirFoco(e.key === "F2" ? "entrada" : "salida");
      if (ruta !== "/operacion") void navegar({ to: "/operacion" });
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [opera, ruta, navegar]);

  return (
    <div className="flex h-full bg-concreto text-slate-900">
      <MenuLateral ruta={ruta} />
      <div className="flex min-w-0 flex-1 flex-col">
        <BarraEstado opera={opera} />
        <main className="flex-1 overflow-auto px-7 py-6">
          {avisoCopia && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-3 rounded-md border-l-4 border-amber-600 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
            >
              <span>{avisoCopia}</span>
              <button
                type="button"
                className="shrink-0 font-semibold underline"
                onClick={() => setAvisoCopia(null)}
              >
                Cerrar
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function MenuLateral({ ruta }: { ruta: string }) {
  const sesion = useSesion();
  const cerrar = useCerrarSesion();
  const navegar = useNavigate();
  const [cambiandoClave, setCambiandoClave] = useState(false);
  const guias = useGuias();
  const modulos = MODULOS.map((m) => ({
    ...m,
    pantallas: m.pantallas.filter((p) => !p.permiso || puede(sesion, p.permiso)),
  })).filter((m) => m.pantallas.length > 0);

  // Los grupos largos se pliegan para que el menú quepa en pantallas bajas; el del módulo
  // abierto siempre se ve desplegado.
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const contieneRuta = (m: (typeof modulos)[number]) => m.pantallas.some((p) => p.ruta === ruta);

  return (
    <nav aria-label="Menú principal" className="flex w-60 shrink-0 flex-col bg-slate-800 text-slate-100">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <span
          aria-hidden
          className="inline-flex h-7 items-center rounded-[4px] border-2 border-slate-900 bg-white px-1.5 font-placa text-base leading-none font-bold tracking-wider text-slate-900 shadow-[inset_0_0_0_1.5px_white,0_0_0_1px_rgb(255_255_255/0.5)]"
        >
          PB
        </span>
        <span className="text-[1.0625rem] font-bold tracking-tight">PlacaBlanca</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {modulos.map((m) => {
          const unico = m.pantallas.length === 1;
          if (unico) {
            const p = m.pantallas[0];
            return <Enlace key={p.ruta} ruta={p.ruta} titulo={p.titulo} />;
          }
          const activo = contieneRuta(m);
          const abierto = activo || (abiertos[m.nombre] ?? m.pantallas.length <= 3);
          return (
            <div key={m.nombre} className="mt-3">
              <button
                type="button"
                aria-expanded={abierto}
                disabled={activo}
                onClick={() => setAbiertos((a) => ({ ...a, [m.nombre]: !abierto }))}
                className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-[0.8125rem] font-semibold text-slate-400 hover:text-slate-100 disabled:hover:text-slate-400"
              >
                {m.nombre}
                {!activo && (
                  <svg
                    aria-hidden
                    viewBox="0 0 12 12"
                    className={`h-3 w-3 transition-transform ${abierto ? "rotate-90" : ""}`}
                  >
                    <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                )}
              </button>
              {abierto && m.pantallas.map((p) => <Enlace key={p.ruta} ruta={p.ruta} titulo={p.titulo} />)}
            </div>
          );
        })}
      </div>

      {sesion && (
        <div className="border-t border-slate-700 px-5 py-4 text-sm">
          <div className="font-semibold">{sesion.nombre}</div>
          <div className="text-xs text-slate-400">{NOMBRE_ROL[sesion.rol]}</div>
          <button
            type="button"
            role="switch"
            aria-checked={guias.visibles}
            onClick={guias.alternar}
            className="mt-3 flex w-full items-center justify-between rounded-md py-1 text-[0.8125rem] text-slate-300 hover:text-white"
          >
            Guías de uso
            <span
              aria-hidden
              className={`relative h-4 w-7 rounded-full transition-colors ${guias.visibles ? "bg-placa" : "bg-slate-600"}`}
            >
              <span
                className={`absolute top-0.5 h-3 w-3 rounded-full bg-slate-900 transition-[left] ${guias.visibles ? "left-3.5" : "left-0.5"}`}
              />
            </span>
          </button>
          <div className="mt-2 flex gap-4 text-[0.8125rem]">
            <button className="text-slate-300 hover:text-white" onClick={() => setCambiandoClave(true)}>
              Cambiar clave
            </button>
            <button
              className="text-slate-300 hover:text-white"
              onClick={() => cerrar.mutate(undefined, { onSuccess: () => navegar({ to: "/" }) })}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
      <DialogoCambiarClave abierto={cambiandoClave} onCerrar={() => setCambiandoClave(false)} />
    </nav>
  );
}

function Enlace({ ruta, titulo }: { ruta: string; titulo: string }) {
  return (
    <Link
      to={ruta}
      className="relative mt-0.5 block rounded-md px-3 py-[0.4375rem] text-sm text-slate-200 hover:bg-slate-700/60 hover:text-white"
      activeProps={{
        className:
          "bg-slate-700 font-semibold text-white before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-placa",
      }}
      activeOptions={{ exact: true }}
    >
      {titulo}
    </Link>
  );
}

const formatoHora = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const formatoFecha = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long" });

/** Arriba de cada pantalla: el parqueadero, el estado del turno, los atajos y la hora. */
function BarraEstado({ opera }: { opera: boolean }) {
  const parqueadero = useParqueadero();
  const turno = useTurnoAbierto();
  const ahora = useAhora(15_000);
  const fecha = new Date(ahora);

  return (
    <header className="flex h-12 shrink-0 items-center gap-6 border-b border-slate-200 bg-white px-7 text-sm">
      <span className="truncate font-semibold text-slate-800">{parqueadero.data?.nombre ?? ""}</span>
      {opera && turno.data !== undefined && (
        <Link
          to={turno.data ? "/operacion/turno" : "/operacion"}
          className="flex items-center gap-2 rounded-md px-2 py-1 whitespace-nowrap text-slate-600 hover:bg-slate-100"
        >
          <span
            aria-hidden
            className={`h-2 w-2 rounded-full ${turno.data ? "bg-green-700" : "bg-slate-400"}`}
          />
          {turno.data
            ? `Turno abierto desde las ${formatoHora.format(new Date(turno.data.abierto_en))}`
            : "Sin turno abierto"}
        </Link>
      )}
      <div className="ml-auto flex items-center gap-5 text-slate-500">
        {opera && (
          <span className="hidden items-center gap-3 text-xs lg:flex">
            <span className="flex items-center gap-1.5">
              <Tecla>F2</Tecla> Entrada
            </span>
            <span className="flex items-center gap-1.5">
              <Tecla>F4</Tecla> Salida
            </span>
          </span>
        )}
        <span className="text-right whitespace-nowrap">
          <span className="hidden first-letter:uppercase xl:inline-block">{formatoFecha.format(fecha)}</span>
          <span className="ml-2 font-placa text-lg font-semibold text-slate-800 tabular-nums">
            {formatoHora.format(fecha)}
          </span>
        </span>
      </div>
    </header>
  );
}
