import type { Modulo } from "@/modulos/tipos";
import { PantallaInicio } from "./PantallaInicio";

export const moduloInicio: Modulo = {
  nombre: "Inicio",
  pantallas: [{ ruta: "/", titulo: "Inicio", componente: PantallaInicio }],
};
