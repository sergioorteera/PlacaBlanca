import type { Modulo } from "@/modulos/tipos";
import { PantallaAnulaciones } from "./PantallaAnulaciones";
import { PantallaCierres } from "./PantallaCierres";

export const moduloCaja: Modulo = {
  nombre: "Caja",
  pantallas: [
    {
      ruta: "/caja/cierres",
      titulo: "Cierres de caja",
      componente: PantallaCierres,
      permiso: "ver_contabilidad",
    },
    // El cajero puede pedir una anulación; siempre la autoriza un administrador con su clave.
    { ruta: "/caja/anulaciones", titulo: "Anulaciones", componente: PantallaAnulaciones, permiso: "operar" },
  ],
};
