import { useEffect, useState } from "react";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { NOMBRE_ROL, puede } from "@/core/permisos";
import { enEscritorio, nativo } from "@/data/plataforma/nativo";
import { DialogoCambiarClave } from "@/modulos/acceso/DialogoCambiarClave";
import { useCerrarSesion, useSesion } from "@/modulos/acceso/sesion";
import { MODULOS } from "./modulos";

/** Estructura fija de la ventana: menú lateral según el rol y área de trabajo. */
export function Marco() {
  const sesion = useSesion();
  const cerrar = useCerrarSesion();
  const navegar = useNavigate();
  const [cambiandoClave, setCambiandoClave] = useState(false);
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
  const enlace = "block rounded px-3 py-2 text-sm hover:bg-slate-700";

  const modulos = MODULOS.map((m) => ({
    ...m,
    pantallas: m.pantallas.filter((p) => !p.permiso || puede(sesion, p.permiso)),
  })).filter((m) => m.pantallas.length > 0);

  return (
    <div className="flex h-full bg-slate-50 text-slate-900">
      <nav className="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto bg-slate-800 p-3 text-slate-100">
        <div className="px-3 py-2 text-lg font-bold">PlacaBlanca</div>
        {modulos.map((m) => (
          <div key={m.nombre}>
            {m.pantallas.length > 1 || m.nombre !== m.pantallas[0]?.titulo ? (
              <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {m.nombre}
              </div>
            ) : null}
            {m.pantallas.map((p) => (
              <Link
                key={p.ruta}
                to={p.ruta}
                className={enlace}
                activeProps={{ className: "bg-slate-700" }}
                activeOptions={{ exact: true }}
              >
                {p.titulo}
              </Link>
            ))}
          </div>
        ))}
        {sesion && (
          <div className="mt-auto border-t border-slate-700 px-3 pt-3 text-sm">
            <div className="font-medium">{sesion.nombre}</div>
            <div className="mb-2 text-xs text-slate-400">{NOMBRE_ROL[sesion.rol]}</div>
            <button
              className="block py-1 text-slate-300 hover:text-white"
              onClick={() => setCambiandoClave(true)}
            >
              Cambiar mi clave
            </button>
            <button
              className="block py-1 text-slate-300 hover:text-white"
              onClick={() => cerrar.mutate(undefined, { onSuccess: () => navegar({ to: "/" }) })}
            >
              Cerrar sesión
            </button>
          </div>
        )}
      </nav>
      <main className="flex-1 overflow-auto p-6">
        {avisoCopia && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <span>{avisoCopia}</span>
            <button type="button" className="shrink-0 underline" onClick={() => setAvisoCopia(null)}>
              Cerrar
            </button>
          </div>
        )}
        <Outlet />
      </main>
      <DialogoCambiarClave abierto={cambiandoClave} onCerrar={() => setCambiandoClave(false)} />
    </div>
  );
}
