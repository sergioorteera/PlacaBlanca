import type { Modulo } from "@/modulos/tipos";
import { PantallaGastos } from "./PantallaGastos";
import { PantallaReportes } from "./PantallaReportes";

export const moduloContabilidad: Modulo = {
  nombre: "Contabilidad",
  pantallas: [
    {
      ruta: "/contabilidad/reportes",
      titulo: "Reportes",
      componente: PantallaReportes,
      permiso: "ver_contabilidad",
    },
    {
      ruta: "/contabilidad/gastos",
      titulo: "Gastos",
      componente: PantallaGastos,
      permiso: "ver_contabilidad",
    },
  ],
};
