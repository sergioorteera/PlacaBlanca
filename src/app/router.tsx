import { createHashHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import type { PantallaModulo } from "@/modulos/tipos";
import { puede } from "@/core/permisos";
import { useSesion } from "@/modulos/acceso/sesion";
import { Marco } from "./Marco";
import { MODULOS } from "./modulos";

const raiz = createRootRoute({ component: Marco });

/** Aunque la pantalla no esté en el menú, tampoco se puede abrir escribiendo la ruta. */
function conPermiso(p: PantallaModulo) {
  const Pantalla = p.componente;
  return function Protegida() {
    const sesion = useSesion();
    if (p.permiso && !puede(sesion, p.permiso)) {
      return <p className="text-sm text-slate-600">No tiene permiso para ver esta pantalla.</p>;
    }
    return <Pantalla />;
  };
}

const rutas = raiz.addChildren(
  MODULOS.flatMap((m) =>
    m.pantallas.map((p) =>
      createRoute({ getParentRoute: () => raiz, path: p.ruta, component: conPermiso(p) }),
    ),
  ),
);

// Historial con # para que las rutas funcionen igual empaquetadas en Tauri.
export const router = createRouter({ routeTree: rutas, history: createHashHistory() });
