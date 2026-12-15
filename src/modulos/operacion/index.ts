import type { Modulo } from "@/modulos/tipos";
import { PantallaOperacion } from "./PantallaOperacion";
import { PantallaTurno } from "./PantallaTurno";

export const moduloOperacion: Modulo = {
  nombre: "Operación",
  pantallas: [
    { ruta: "/operacion", titulo: "Entradas y salidas", componente: PantallaOperacion, permiso: "operar" },
    { ruta: "/operacion/turno", titulo: "Turno y cierre", componente: PantallaTurno, permiso: "operar" },
  ],
};
