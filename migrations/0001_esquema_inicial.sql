-- PlacaBlanca: esquema inicial (19 tablas)
-- Convenciones:
--   * Llaves primarias UUID v7 en texto, generadas por la app.
--   * Dinero en pesos enteros (INTEGER), nunca decimales.
--   * Fechas en texto ISO 8601 con zona (2026-12-15T14:30:00-05:00).
--   * Nada se borra: lo anulado cambia de estado y queda en anulaciones y auditoria.

-- ============================================================
-- Configuración
-- ============================================================

CREATE TABLE parqueadero (
  id                 TEXT PRIMARY KEY,
  nombre             TEXT NOT NULL,
  nit                TEXT NOT NULL DEFAULT '',
  direccion          TEXT NOT NULL DEFAULT '',
  telefono           TEXT NOT NULL DEFAULT '',
  leyenda_recibo     TEXT NOT NULL DEFAULT 'Documento interno, no es factura',
  ancho_papel        INTEGER NOT NULL DEFAULT 80 CHECK (ancho_papel IN (58, 80)),
  pagina_codigos     TEXT NOT NULL DEFAULT 'PC850' CHECK (pagina_codigos IN ('PC850', 'WPC1252')),
  numero_pagina_codigos INTEGER NOT NULL DEFAULT 2 CHECK (numero_pagina_codigos BETWEEN 0 AND 255),
  impresora_conexion TEXT NOT NULL DEFAULT 'ninguna'
                     CHECK (impresora_conexion IN ('ninguna', 'usb', 'red', 'spooler', 'archivo')),
  impresora_destino  TEXT NOT NULL DEFAULT '',
  -- Garantiza una sola fila.
  unica              INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (unica = 1)
);

CREATE TABLE usuarios (
  id          TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL,
  usuario     TEXT NOT NULL UNIQUE,
  hash_clave  TEXT NOT NULL,
  rol         TEXT NOT NULL CHECK (rol IN ('admin', 'cajero')),
  activo      INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  creado_en   TEXT NOT NULL
);

CREATE TABLE tipos_vehiculo (
  id      TEXT PRIMARY KEY,
  nombre  TEXT NOT NULL UNIQUE,
  cupos   INTEGER NOT NULL DEFAULT 0 CHECK (cupos >= 0),
  activo  INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE tarifas (
  id                   TEXT PRIMARY KEY,
  tipo_vehiculo_id     TEXT NOT NULL REFERENCES tipos_vehiculo(id),
  modalidad            TEXT NOT NULL CHECK (modalidad IN ('minuto', 'hora_fraccion', 'plena')),
  valor_minuto         INTEGER NOT NULL DEFAULT 0 CHECK (valor_minuto >= 0),
  valor_hora           INTEGER NOT NULL DEFAULT 0 CHECK (valor_hora >= 0),
  minutos_fraccion     INTEGER NOT NULL DEFAULT 15 CHECK (minutos_fraccion > 0),
  valor_fraccion       INTEGER NOT NULL DEFAULT 0 CHECK (valor_fraccion >= 0),
  horas_plena          INTEGER NOT NULL DEFAULT 24 CHECK (horas_plena IN (12, 24)),
  valor_plena          INTEGER NOT NULL DEFAULT 0 CHECK (valor_plena >= 0),
  minutos_gracia       INTEGER NOT NULL DEFAULT 0 CHECK (minutos_gracia >= 0),
  cobro_minimo         INTEGER NOT NULL DEFAULT 0 CHECK (cobro_minimo >= 0),
  tope_dia             INTEGER CHECK (tope_dia IS NULL OR tope_dia >= 0),
  valor_nocturno       INTEGER CHECK (valor_nocturno IS NULL OR valor_nocturno >= 0),
  hora_inicio_nocturno TEXT,  -- 'HH:MM'
  hora_fin_nocturno    TEXT,  -- 'HH:MM'
  redondeo             INTEGER NOT NULL DEFAULT 50 CHECK (redondeo IN (1, 50, 100)),
  vigente_desde        TEXT NOT NULL,
  vigente_hasta        TEXT
);
CREATE INDEX idx_tarifas_tipo_vigencia ON tarifas(tipo_vehiculo_id, vigente_desde);

CREATE TABLE planes_mensualidad (
  id                TEXT PRIMARY KEY,
  tipo_vehiculo_id  TEXT NOT NULL REFERENCES tipos_vehiculo(id),
  nombre            TEXT NOT NULL,
  dias              INTEGER NOT NULL CHECK (dias > 0),
  valor             INTEGER NOT NULL CHECK (valor >= 0),
  activo            INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE medios_pago (
  id           TEXT PRIMARY KEY,
  nombre       TEXT NOT NULL UNIQUE,
  es_efectivo  INTEGER NOT NULL DEFAULT 0 CHECK (es_efectivo IN (0, 1)),
  activo       INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE consecutivos (
  nombre     TEXT PRIMARY KEY CHECK (nombre IN ('tiquete', 'recibo', 'cierre')),
  prefijo    TEXT NOT NULL DEFAULT '',
  siguiente  INTEGER NOT NULL DEFAULT 1 CHECK (siguiente >= 1)
);

-- ============================================================
-- Operación
-- ============================================================

CREATE TABLE clientes (
  id         TEXT PRIMARY KEY,
  nombre     TEXT NOT NULL,
  documento  TEXT NOT NULL DEFAULT '',
  telefono   TEXT NOT NULL DEFAULT '',
  correo     TEXT NOT NULL DEFAULT ''
);

CREATE TABLE vehiculos (
  id                TEXT PRIMARY KEY,
  placa             TEXT NOT NULL UNIQUE,
  tipo_vehiculo_id  TEXT NOT NULL REFERENCES tipos_vehiculo(id),
  cliente_id        TEXT REFERENCES clientes(id),
  observacion       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE suscripciones (
  id           TEXT PRIMARY KEY,
  cliente_id   TEXT NOT NULL REFERENCES clientes(id),
  vehiculo_id  TEXT NOT NULL REFERENCES vehiculos(id),
  plan_id      TEXT NOT NULL REFERENCES planes_mensualidad(id),
  inicio       TEXT NOT NULL,
  fin          TEXT NOT NULL,
  valor        INTEGER NOT NULL CHECK (valor >= 0),
  estado       TEXT NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'vencida', 'anulada')),
  CHECK (fin > inicio)
);
CREATE INDEX idx_suscripciones_vehiculo ON suscripciones(vehiculo_id, estado, fin);

-- ============================================================
-- Caja
-- ============================================================

CREATE TABLE turnos (
  id                 TEXT PRIMARY KEY,
  usuario_id         TEXT NOT NULL REFERENCES usuarios(id),
  abierto_en         TEXT NOT NULL,
  base_inicial       INTEGER NOT NULL DEFAULT 0 CHECK (base_inicial >= 0),
  cerrado_en         TEXT,
  efectivo_esperado  INTEGER,
  efectivo_contado   INTEGER CHECK (efectivo_contado IS NULL OR efectivo_contado >= 0),
  diferencia         INTEGER,
  estado             TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado'))
);
-- Un cajero solo puede tener un turno abierto.
CREATE UNIQUE INDEX ux_turnos_abierto_por_usuario ON turnos(usuario_id) WHERE estado = 'abierto';

CREATE TABLE estadias (
  id                  TEXT PRIMARY KEY,
  consecutivo         TEXT NOT NULL UNIQUE,
  placa               TEXT NOT NULL,
  tipo_vehiculo_id    TEXT NOT NULL REFERENCES tipos_vehiculo(id),
  tarifa_id           TEXT REFERENCES tarifas(id),
  suscripcion_id      TEXT REFERENCES suscripciones(id),
  entrada_en          TEXT NOT NULL,
  salida_en           TEXT,
  minutos             INTEGER CHECK (minutos IS NULL OR minutos >= 0),
  valor               INTEGER CHECK (valor IS NULL OR valor >= 0),
  detalle_cobro       TEXT CHECK (detalle_cobro IS NULL OR json_valid(detalle_cobro)),
  estado              TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'cerrada', 'anulada')),
  turno_entrada_id    TEXT REFERENCES turnos(id),
  turno_salida_id     TEXT REFERENCES turnos(id),
  usuario_entrada_id  TEXT REFERENCES usuarios(id),
  usuario_salida_id   TEXT REFERENCES usuarios(id),
  CHECK (estado <> 'cerrada' OR (salida_en IS NOT NULL AND valor IS NOT NULL))
);
-- Una placa solo puede tener una estadía abierta.
CREATE UNIQUE INDEX ux_estadias_placa_abierta ON estadias(placa) WHERE estado = 'abierta';
CREATE INDEX idx_estadias_entrada ON estadias(entrada_en);

CREATE TABLE pagos (
  id                  TEXT PRIMARY KEY,
  consecutivo_recibo  TEXT NOT NULL UNIQUE,
  fecha               TEXT NOT NULL,
  concepto            TEXT NOT NULL CHECK (concepto IN ('estadia', 'mensualidad')),
  valor               INTEGER NOT NULL CHECK (valor >= 0),
  estado              TEXT NOT NULL DEFAULT 'valido' CHECK (estado IN ('valido', 'anulado')),
  turno_id            TEXT NOT NULL REFERENCES turnos(id),
  usuario_id          TEXT NOT NULL REFERENCES usuarios(id),
  medio_pago_id       TEXT NOT NULL REFERENCES medios_pago(id),
  estadia_id          TEXT REFERENCES estadias(id),
  suscripcion_id      TEXT REFERENCES suscripciones(id),
  -- Un pago apunta a una estadía o a una mensualidad, nunca a las dos.
  CHECK ((estadia_id IS NOT NULL) + (suscripcion_id IS NOT NULL) = 1),
  CHECK ((concepto = 'estadia') = (estadia_id IS NOT NULL))
);
CREATE INDEX idx_pagos_fecha ON pagos(fecha);
CREATE INDEX idx_pagos_turno ON pagos(turno_id);

CREATE TABLE movimientos_caja (
  id          TEXT PRIMARY KEY,
  turno_id    TEXT NOT NULL REFERENCES turnos(id),
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id),
  tipo        TEXT NOT NULL CHECK (tipo IN ('retiro', 'ingreso')),
  valor       INTEGER NOT NULL CHECK (valor > 0),
  motivo      TEXT NOT NULL,
  fecha       TEXT NOT NULL
);

CREATE TABLE anulaciones (
  id                TEXT PRIMARY KEY,
  entidad           TEXT NOT NULL CHECK (entidad IN ('pago', 'estadia')),
  entidad_id        TEXT NOT NULL,
  motivo            TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  fecha             TEXT NOT NULL,
  usuario_admin_id  TEXT NOT NULL REFERENCES usuarios(id)
);

-- ============================================================
-- Contabilidad y control
-- ============================================================

CREATE TABLE categorias_gasto (
  id      TEXT PRIMARY KEY,
  nombre  TEXT NOT NULL UNIQUE,
  activo  INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE gastos (
  id             TEXT PRIMARY KEY,
  fecha          TEXT NOT NULL,
  descripcion    TEXT NOT NULL,
  valor          INTEGER NOT NULL CHECK (valor >= 0),
  soporte        TEXT,
  categoria_id   TEXT NOT NULL REFERENCES categorias_gasto(id),
  medio_pago_id  TEXT NOT NULL REFERENCES medios_pago(id),
  usuario_id     TEXT NOT NULL REFERENCES usuarios(id),
  turno_id       TEXT REFERENCES turnos(id)  -- solo si salió del cajón
);
CREATE INDEX idx_gastos_fecha ON gastos(fecha);

CREATE TABLE impresiones (
  id              TEXT PRIMARY KEY,
  documento_tipo  TEXT NOT NULL CHECK (documento_tipo IN ('tiquete', 'recibo', 'cierre', 'prueba')),
  documento_id    TEXT,
  es_copia        INTEGER NOT NULL DEFAULT 0 CHECK (es_copia IN (0, 1)),
  fecha           TEXT NOT NULL,
  usuario_id      TEXT REFERENCES usuarios(id)
);
CREATE INDEX idx_impresiones_documento ON impresiones(documento_tipo, documento_id);

CREATE TABLE auditoria (
  id          TEXT PRIMARY KEY,
  fecha       TEXT NOT NULL,
  accion      TEXT NOT NULL,
  entidad     TEXT NOT NULL,
  entidad_id  TEXT,
  datos       TEXT CHECK (datos IS NULL OR json_valid(datos)),
  usuario_id  TEXT REFERENCES usuarios(id)
);
CREATE INDEX idx_auditoria_fecha ON auditoria(fecha);

-- ============================================================
-- Vistas para reportes
-- ============================================================

CREATE VIEW v_ingresos AS
SELECT p.id, p.fecha, substr(p.fecha, 1, 7) AS mes, p.concepto, p.valor,
       p.medio_pago_id, mp.nombre AS medio_pago, mp.es_efectivo,
       p.turno_id, p.usuario_id, p.estadia_id, p.suscripcion_id
FROM pagos p
JOIN medios_pago mp ON mp.id = p.medio_pago_id
WHERE p.estado = 'valido';

CREATE VIEW v_egresos AS
SELECT g.id, g.fecha, substr(g.fecha, 1, 7) AS mes, g.descripcion, g.valor,
       g.categoria_id, c.nombre AS categoria, g.medio_pago_id, g.turno_id, g.usuario_id
FROM gastos g
JOIN categorias_gasto c ON c.id = g.categoria_id;

CREATE VIEW v_resultado_mensual AS
WITH ing AS (
  SELECT mes, SUM(valor) AS total FROM v_ingresos GROUP BY mes
), egr AS (
  SELECT mes, SUM(valor) AS total FROM v_egresos GROUP BY mes
), meses AS (
  SELECT mes FROM ing UNION SELECT mes FROM egr
)
SELECT m.mes,
       COALESCE(i.total, 0) AS ingresos,
       COALESCE(e.total, 0) AS gastos,
       COALESCE(i.total, 0) - COALESCE(e.total, 0) AS utilidad
FROM meses m
LEFT JOIN ing i ON i.mes = m.mes
LEFT JOIN egr e ON e.mes = m.mes;

CREATE VIEW v_ocupacion AS
SELECT t.id AS tipo_vehiculo_id, t.nombre, t.cupos,
       COUNT(e.id) AS ocupados,
       t.cupos - COUNT(e.id) AS disponibles
FROM tipos_vehiculo t
LEFT JOIN estadias e ON e.tipo_vehiculo_id = t.id AND e.estado = 'abierta'
WHERE t.activo = 1
GROUP BY t.id, t.nombre, t.cupos;
