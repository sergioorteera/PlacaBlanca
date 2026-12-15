import type { Modulo } from "@/modulos/tipos";
import { moduloInicio } from "@/modulos/inicio";
import { moduloImpresora } from "@/modulos/impresora";

/** Módulos activos, en el orden en que aparecen en el menú. */
export const MODULOS: Modulo[] = [moduloInicio, moduloImpresora];
