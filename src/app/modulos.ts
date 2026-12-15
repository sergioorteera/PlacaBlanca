import type { Modulo } from "@/modulos/tipos";
import { moduloInicio } from "@/modulos/inicio";
import { moduloCaja } from "@/modulos/caja";
import { moduloContabilidad } from "@/modulos/contabilidad";
import { moduloConfiguracion } from "@/modulos/configuracion";
import { moduloMensualidades } from "@/modulos/mensualidades";
import { moduloOperacion } from "@/modulos/operacion";
import { moduloUsuarios } from "@/modulos/usuarios";

/** Módulos activos, en el orden en que aparecen en el menú. */
export const MODULOS: Modulo[] = [
  moduloInicio,
  moduloOperacion,
  moduloMensualidades,
  moduloCaja,
  moduloContabilidad,
  moduloConfiguracion,
  moduloUsuarios,
];
