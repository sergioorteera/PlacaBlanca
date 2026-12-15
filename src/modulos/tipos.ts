import type { JSX } from "react";

/**
 * Cada módulo de negocio declara sus pantallas aquí. El marco arma el menú y las rutas
 * a partir de esta lista, así agregar un módulo no obliga a tocar el enrutador.
 * En el módulo 2 se agregan los roles que pueden ver cada pantalla.
 */
export interface PantallaModulo {
  ruta: string;
  titulo: string;
  componente: () => JSX.Element;
}

export interface Modulo {
  nombre: string;
  pantallas: PantallaModulo[];
}
