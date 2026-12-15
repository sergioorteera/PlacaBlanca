/**
 * Qué puede hacer cada rol. La interfaz lo usa para mostrar u ocultar opciones y los
 * repositorios lo exigen antes de cada acción; la capa nativa lo vuelve a verificar.
 */
export type Rol = "admin" | "cajero";

export interface Sesion {
  usuario_id: string;
  nombre: string;
  usuario: string;
  rol: Rol;
}

export type Accion =
  | "operar" // registrar entradas, salidas y cobros en su turno
  | "configurar" // datos del parqueadero, tipos, tarifas, medios de pago, impresora
  | "gestionar_usuarios"
  | "anular"
  | "ver_contabilidad";

const PERMISOS: Record<Rol, readonly Accion[]> = {
  admin: ["operar", "configurar", "gestionar_usuarios", "anular", "ver_contabilidad"],
  cajero: ["operar"],
};

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: "Administrador",
  cajero: "Cajero",
};

export function puede(sesion: Pick<Sesion, "rol"> | null | undefined, accion: Accion): boolean {
  return !!sesion && PERMISOS[sesion.rol].includes(accion);
}

export class SinPermiso extends Error {
  constructor(mensaje = "No tiene permiso para esta acción") {
    super(mensaje);
    this.name = "SinPermiso";
  }
}

/** Lanza un error si no hay sesión o el rol no permite la acción. Devuelve la sesión. */
export function exigir(sesion: Sesion | null | undefined, accion: Accion): Sesion {
  if (!sesion) throw new SinPermiso("Debe iniciar sesión");
  if (!puede(sesion, accion)) throw new SinPermiso();
  return sesion;
}
