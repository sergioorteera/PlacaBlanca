import type { Modulo } from "@/modulos/tipos";
import { PantallaImpresora } from "./PantallaImpresora";

export const moduloImpresora: Modulo = {
  nombre: "Configuración",
  pantallas: [{ ruta: "/impresora", titulo: "Impresora", componente: PantallaImpresora }],
};
