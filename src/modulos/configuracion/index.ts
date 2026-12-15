import type { Modulo } from "@/modulos/tipos";
import { PantallaCopias } from "./PantallaCopias";
import { PantallaMediosPago, PantallaTiposVehiculo } from "./PantallaCatalogos";
import { PantallaImpresora } from "./PantallaImpresora";
import { PantallaParqueadero } from "./PantallaParqueadero";
import { PantallaPlanes } from "./PantallaPlanes";
import { PantallaTarifas } from "./PantallaTarifas";

export const moduloConfiguracion: Modulo = {
  nombre: "Configuración",
  pantallas: [
    {
      ruta: "/configuracion/parqueadero",
      titulo: "Parqueadero",
      componente: PantallaParqueadero,
      permiso: "configurar",
    },
    {
      ruta: "/configuracion/tipos",
      titulo: "Vehículos y cupos",
      componente: PantallaTiposVehiculo,
      permiso: "configurar",
    },
    { ruta: "/configuracion/tarifas", titulo: "Tarifas", componente: PantallaTarifas, permiso: "configurar" },
    {
      ruta: "/configuracion/planes",
      titulo: "Planes de mensualidad",
      componente: PantallaPlanes,
      permiso: "configurar",
    },
    {
      ruta: "/configuracion/medios-pago",
      titulo: "Medios de pago",
      componente: PantallaMediosPago,
      permiso: "configurar",
    },
    {
      ruta: "/configuracion/impresora",
      titulo: "Impresora",
      componente: PantallaImpresora,
      permiso: "configurar",
    },
    {
      ruta: "/configuracion/copias",
      titulo: "Copias de seguridad",
      componente: PantallaCopias,
      permiso: "configurar",
    },
  ],
};
