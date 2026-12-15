-- Módulo 2: configuración y usuarios.

-- Minutos sin actividad antes de bloquear la sesión. 0 = nunca.
ALTER TABLE parqueadero ADD COLUMN minutos_bloqueo INTEGER NOT NULL DEFAULT 15
  CHECK (minutos_bloqueo BETWEEN 0 AND 480);

-- Solo una tarifa vigente (sin fecha de cierre) por tipo de vehículo.
-- Cambiar un precio cierra la anterior y crea una nueva: nunca se edita una tarifa usada.
CREATE UNIQUE INDEX ux_tarifas_vigente_por_tipo ON tarifas(tipo_vehiculo_id) WHERE vigente_hasta IS NULL;

-- La hora de la franja nocturna va completa o no va.
CREATE TRIGGER tarifas_franja_nocturna_completa
BEFORE INSERT ON tarifas
WHEN (NEW.valor_nocturno IS NULL) <> (NEW.hora_inicio_nocturno IS NULL)
  OR (NEW.hora_inicio_nocturno IS NULL) <> (NEW.hora_fin_nocturno IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'La franja nocturna necesita valor, hora de inicio y hora de fin');
END;

-- Un usuario no se borra; se desactiva. Índice para el inicio de sesión.
CREATE INDEX idx_usuarios_activo ON usuarios(usuario, activo);
