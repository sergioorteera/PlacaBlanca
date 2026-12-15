import {
  Link,
  Outlet,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { Inicio } from "./pantallas/Inicio";
import { Impresora } from "./pantallas/Impresora";
import { enEscritorio } from "./data/nativo";

function Marco() {
  const enlace = "rounded px-3 py-2 text-sm hover:bg-slate-700";
  return (
    <div className="flex h-full bg-slate-50 text-slate-900">
      <nav className="flex w-56 flex-col gap-1 bg-slate-800 p-3 text-slate-100">
        <div className="mb-4 px-3 py-2 text-lg font-bold">PlacaBlanca</div>
        <Link to="/" className={enlace} activeProps={{ className: "bg-slate-700" }}>
          Inicio
        </Link>
        <Link to="/impresora" className={enlace} activeProps={{ className: "bg-slate-700" }}>
          Impresora
        </Link>
      </nav>
      <main className="flex-1 overflow-auto p-6">
        {!enEscritorio() && (
          <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Está viendo la interfaz en un navegador. La base de datos y la impresora solo funcionan
            dentro de la aplicación de escritorio (<code>npm run tauri dev</code>).
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

const raiz = createRootRoute({ component: Marco });

const rutas = raiz.addChildren([
  createRoute({ getParentRoute: () => raiz, path: "/", component: Inicio }),
  createRoute({ getParentRoute: () => raiz, path: "/impresora", component: Impresora }),
]);

// Historial con # para que las rutas funcionen igual empaquetadas en Tauri.
export const router = createRouter({ routeTree: rutas, history: createHashHistory() });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
