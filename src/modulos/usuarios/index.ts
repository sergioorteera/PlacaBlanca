import type { Modulo } from "@/modulos/tipos";
import { PantallaUsuarios } from "./PantallaUsuarios";

export const moduloUsuarios: Modulo = {
  nombre: "Administración",
  pantallas: [
    { ruta: "/usuarios", titulo: "Usuarios", componente: PantallaUsuarios, permiso: "gestionar_usuarios" },
  ],
};
