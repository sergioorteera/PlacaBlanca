/**
 * Tipos de las 19 tablas para Kysely. Deben coincidir con migrations/*.sql.
 * Fechas: texto ISO 8601 con zona. Dinero: pesos enteros. Booleanos: 0 o 1.
 */
import type { TipoDocumento } from "@/core/validacion/colombia";
type Bool = 0 | 1;

export interface TablaParqueadero {
  id: string;
  nombre: string;
  nit: string;
  direccion: string;
  telefono: string;
  leyenda_recibo: string;
  ancho_papel: 58 | 80;
  pagina_codigos: "PC850" | "WPC1252";
  numero_pagina_codigos: number;
  impresora_conexion: "ninguna" | "usb" | "red" | "spooler" | "archivo";
  impresora_destino: string;
  minutos_bloqueo: number;
  /** Carpeta adicional para las copias de seguridad (USB o nube); vacío si no hay. */
  carpeta_copias: string;
  /** 1 cuando el administrador terminó (u omitió) el asistente de primer uso. */
  asistente_completado: 0 | 1;
  unica: 1;
}

export interface TablaUsuarios {
  id: string;
  nombre: string;
  usuario: string;
  hash_clave: string;
  rol: "admin" | "cajero";
  activo: Bool;
  creado_en: string;
}

export interface TablaTiposVehiculo {
  id: string;
  nombre: string;
  cupos: number;
  activo: Bool;
}

export interface TablaTarifas {
  id: string;
  tipo_vehiculo_id: string;
  modalidad: "minuto" | "hora_fraccion" | "plena";
  valor_minuto: number;
  valor_hora: number;
  minutos_fraccion: number;
  valor_fraccion: number;
  horas_plena: 12 | 24;
  valor_plena: number;
  minutos_gracia: number;
  cobro_minimo: number;
  tope_dia: number | null;
  valor_nocturno: number | null;
  hora_inicio_nocturno: string | null;
  hora_fin_nocturno: string | null;
  redondeo: 1 | 50 | 100;
  vigente_desde: string;
  vigente_hasta: string | null;
}

export interface TablaPlanesMensualidad {
  id: string;
  tipo_vehiculo_id: string;
  nombre: string;
  dias: number;
  valor: number;
  activo: Bool;
}

export interface TablaMediosPago {
  id: string;
  nombre: string;
  es_efectivo: Bool;
  activo: Bool;
}

export interface TablaConsecutivos {
  nombre: "tiquete" | "recibo" | "cierre";
  prefijo: string;
  siguiente: number;
}

export interface TablaClientes {
  id: string;
  nombre: string;
  tipo_documento: TipoDocumento;
  documento: string;
  telefono: string;
  correo: string;
}

export interface TablaVehiculos {
  id: string;
  placa: string;
  tipo_vehiculo_id: string;
  cliente_id: string | null;
  observacion: string;
}

export interface TablaSuscripciones {
  id: string;
  cliente_id: string;
  vehiculo_id: string;
  plan_id: string;
  inicio: string;
  fin: string;
  valor: number;
  estado: "vigente" | "vencida" | "anulada";
}

export interface TablaEstadias {
  id: string;
  consecutivo: string;
  placa: string;
  tipo_vehiculo_id: string;
  tarifa_id: string | null;
  suscripcion_id: string | null;
  entrada_en: string;
  salida_en: string | null;
  minutos: number | null;
  valor: number | null;
  detalle_cobro: string | null;
  estado: "abierta" | "cerrada" | "anulada";
  turno_entrada_id: string | null;
  turno_salida_id: string | null;
  usuario_entrada_id: string | null;
  usuario_salida_id: string | null;
}

export interface TablaTurnos {
  id: string;
  usuario_id: string;
  abierto_en: string;
  base_inicial: number;
  cerrado_en: string | null;
  efectivo_esperado: number | null;
  efectivo_contado: number | null;
  diferencia: number | null;
  estado: "abierto" | "cerrado";
  consecutivo_cierre: string | null;
  /** Conteo de billetes y monedas del cierre, en JSON. */
  arqueo: string | null;
  cerrado_por: string | null;
}

export interface TablaPagos {
  id: string;
  consecutivo_recibo: string;
  fecha: string;
  concepto: "estadia" | "mensualidad";
  valor: number;
  estado: "valido" | "anulado";
  turno_id: string;
  usuario_id: string;
  medio_pago_id: string;
  estadia_id: string | null;
  suscripcion_id: string | null;
  /** Efectivo que entregó el cliente, para calcular el cambio. Null si no fue en efectivo. */
  recibido: number | null;
}

export interface TablaMovimientosCaja {
  id: string;
  turno_id: string;
  usuario_id: string;
  tipo: "retiro" | "ingreso";
  valor: number;
  motivo: string;
  fecha: string;
}

export interface TablaAnulaciones {
  id: string;
  entidad: "pago" | "estadia" | "suscripcion" | "gasto";
  entidad_id: string;
  motivo: string;
  fecha: string;
  usuario_admin_id: string;
  /** Quien pidió la anulación (el cajero de la sesión), si no fue el mismo administrador. */
  solicitante_id: string | null;
}

export interface TablaCategoriasGasto {
  id: string;
  nombre: string;
  activo: Bool;
}

export interface TablaGastos {
  id: string;
  fecha: string;
  descripcion: string;
  valor: number;
  soporte: string | null;
  categoria_id: string;
  medio_pago_id: string;
  usuario_id: string;
  /** Si se pagó con el efectivo del cajón: resta del esperado de ese turno. */
  turno_id: string | null;
  estado: "valido" | "anulado";
}

export interface TablaImpresiones {
  id: string;
  documento_tipo: "tiquete" | "recibo" | "cierre" | "prueba";
  documento_id: string | null;
  es_copia: Bool;
  fecha: string;
  usuario_id: string | null;
}

export interface TablaAuditoria {
  id: string;
  fecha: string;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  datos: string | null;
  usuario_id: string | null;
}

export interface VistaOcupacion {
  tipo_vehiculo_id: string;
  nombre: string;
  cupos: number;
  ocupados: number;
  disponibles: number;
}

export interface BaseDatos {
  parqueadero: TablaParqueadero;
  usuarios: TablaUsuarios;
  tipos_vehiculo: TablaTiposVehiculo;
  tarifas: TablaTarifas;
  planes_mensualidad: TablaPlanesMensualidad;
  medios_pago: TablaMediosPago;
  consecutivos: TablaConsecutivos;
  clientes: TablaClientes;
  vehiculos: TablaVehiculos;
  suscripciones: TablaSuscripciones;
  estadias: TablaEstadias;
  turnos: TablaTurnos;
  pagos: TablaPagos;
  movimientos_caja: TablaMovimientosCaja;
  anulaciones: TablaAnulaciones;
  categorias_gasto: TablaCategoriasGasto;
  gastos: TablaGastos;
  impresiones: TablaImpresiones;
  auditoria: TablaAuditoria;
  v_ocupacion: VistaOcupacion;
  v_ingresos: VistaIngresos;
  v_egresos: VistaEgresos;
}

/** Pagos válidos: la única fuente de los ingresos en los reportes. */
export interface VistaIngresos {
  id: string;
  fecha: string;
  mes: string;
  concepto: "estadia" | "mensualidad";
  valor: number;
  medio_pago_id: string;
  medio_pago: string;
  es_efectivo: Bool;
  turno_id: string;
  usuario_id: string;
  estadia_id: string | null;
  suscripcion_id: string | null;
}

/** Gastos válidos: la única fuente de los egresos en los reportes. */
export interface VistaEgresos {
  id: string;
  fecha: string;
  mes: string;
  descripcion: string;
  valor: number;
  categoria_id: string;
  categoria: string;
  medio_pago_id: string;
  turno_id: string | null;
  usuario_id: string;
}
