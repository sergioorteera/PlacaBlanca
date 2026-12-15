import type { Modulo } from "@/modulos/tipos";
import { moduloInicio } from "@/modulos/inicio";
import { moduloConfiguracion } from "@/modulos/configuracion";
import { moduloUsuarios } from "@/modulos/usuarios";

/** Módulos activos, en el orden en que aparecen en el menú. */
export const MODULOS: Modulo[] = [moduloInicio, moduloConfiguracion, moduloUsuarios];
