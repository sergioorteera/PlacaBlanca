import type { JSX } from "react";
import type { Accion } from "@/core/permisos";

/**
 * Cada módulo de negocio declara sus pantallas aquí. El marco arma el menú y las rutas
 * a partir de esta lista, así agregar un módulo no obliga a tocar el enrutador.
 */
export interface PantallaModulo {
  ruta: string;
  titulo: string;
  componente: () => JSX.Element;
  /** Acción que exige la pantalla. Sin permiso no aparece en el menú ni se puede abrir. */
  permiso?: Accion;
}

export interface Modulo {
  nombre: string;
  pantallas: PantallaModulo[];
}
