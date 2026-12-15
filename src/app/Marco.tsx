import { Link, Outlet } from "@tanstack/react-router";
import { enEscritorio } from "@/data/plataforma/nativo";
import { MODULOS } from "./modulos";

/** Estructura fija de la ventana: menú lateral generado desde los módulos y área de trabajo. */
export function Marco() {
  const enlace = "block rounded px-3 py-2 text-sm hover:bg-slate-700";
  return (
    <div className="flex h-full bg-slate-50 text-slate-900">
      <nav className="flex w-56 flex-col gap-4 bg-slate-800 p-3 text-slate-100">
        <div className="px-3 py-2 text-lg font-bold">PlacaBlanca</div>
        {MODULOS.map((m) => (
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
                activeOptions={{ exact: p.ruta === "/" }}
              >
                {p.titulo}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <main className="flex-1 overflow-auto p-6">
        {!enEscritorio() && (
          <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Está viendo la interfaz en un navegador. La base de datos y la impresora solo funcionan dentro de
            la aplicación de escritorio (<code>npm run tauri dev</code>).
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}
