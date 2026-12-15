import { createHashHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Marco } from "./Marco";
import { MODULOS } from "./modulos";

const raiz = createRootRoute({ component: Marco });

const rutas = raiz.addChildren(
  MODULOS.flatMap((m) =>
    m.pantallas.map((p) =>
      createRoute({ getParentRoute: () => raiz, path: p.ruta, component: p.componente }),
    ),
  ),
);

// Historial con # para que las rutas funcionen igual empaquetadas en Tauri.
export const router = createRouter({ routeTree: rutas, history: createHashHistory() });
