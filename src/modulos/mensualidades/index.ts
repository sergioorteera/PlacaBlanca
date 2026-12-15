import type { Modulo } from "@/modulos/tipos";
import { PantallaMensualidades } from "./PantallaMensualidades";

export const moduloMensualidades: Modulo = {
  nombre: "Mensualidades",
  pantallas: [
    { ruta: "/mensualidades", titulo: "Mensualidades", componente: PantallaMensualidades, permiso: "operar" },
  ],
};
