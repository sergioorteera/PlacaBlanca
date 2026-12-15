-- Módulo 5: caja completa (cierre ciego con arqueo, movimientos de caja y anulaciones).

-- Conteo de billetes y monedas del cierre ({"100000": 2, "50000": 1, ...}) y quién cerró
-- (el cajero, o el administrador si el cajero dejó el turno abierto).
ALTER TABLE turnos ADD COLUMN arqueo TEXT CHECK (arqueo IS NULL OR json_valid(arqueo));
ALTER TABLE turnos ADD COLUMN cerrado_por TEXT REFERENCES usuarios(id);
CREATE INDEX idx_turnos_abierto_en ON turnos(abierto_en);
CREATE INDEX idx_movimientos_turno ON movimientos_caja(turno_id);

CREATE TRIGGER turnos_cerrado_por
BEFORE UPDATE OF estado ON turnos
WHEN NEW.estado = 'cerrado' AND usuario_sesion() IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'El cierre debe quedar a nombre de quien cierra')
  WHERE NEW.cerrado_por IS NOT usuario_sesion();
END;

-- ---------- Movimientos de caja ----------

CREATE TRIGGER movimientos_registrar
BEFORE INSERT ON movimientos_caja
WHEN usuario_sesion() IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'El movimiento debe quedar a nombre de quien lo hace')
  WHERE NEW.usuario_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Abra un turno antes de registrar movimientos de caja')
  WHERE NOT EXISTS (
    SELECT 1 FROM turnos WHERE id = NEW.turno_id AND estado = 'abierto' AND usuario_id = usuario_sesion()
  );
  SELECT RAISE(ABORT, 'Escriba el motivo del movimiento') WHERE length(trim(NEW.motivo)) = 0;
END;

CREATE TRIGGER movimientos_inmutables
BEFORE UPDATE ON movimientos_caja
BEGIN
  SELECT RAISE(ABORT, 'Un movimiento de caja no se modifica');
END;

-- ---------- Anulaciones ----------

-- Se agrega 'suscripcion' a las entidades anulables. La tabla está vacía hasta este módulo.
CREATE TABLE anulaciones_nueva (
  id                TEXT PRIMARY KEY,
  entidad           TEXT NOT NULL CHECK (entidad IN ('pago', 'estadia', 'suscripcion')),
  entidad_id        TEXT NOT NULL,
  motivo            TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  fecha             TEXT NOT NULL,
  usuario_admin_id  TEXT NOT NULL REFERENCES usuarios(id),
  solicitante_id    TEXT REFERENCES usuarios(id)
);
INSERT INTO anulaciones_nueva (id, entidad, entidad_id, motivo, fecha, usuario_admin_id)
  SELECT id, entidad, entidad_id, motivo, fecha, usuario_admin_id FROM anulaciones;
DROP TABLE anulaciones;
ALTER TABLE anulaciones_nueva RENAME TO anulaciones;
CREATE UNIQUE INDEX ux_anulaciones_entidad ON anulaciones(entidad, entidad_id);
CREATE INDEX idx_anulaciones_fecha ON anulaciones(fecha);

-- La anulación se registra después de anular la entidad, en la misma transacción.
CREATE TRIGGER anulaciones_registrar
BEFORE INSERT ON anulaciones
BEGIN
  SELECT RAISE(ABORT, 'Solo el administrador puede anular')
  WHERE rol_sesion() IS NOT NULL AND rol_sesion() <> 'admin';
  SELECT RAISE(ABORT, 'La anulación debe quedar a nombre del administrador que la autoriza')
  WHERE usuario_sesion() IS NOT NULL AND NEW.usuario_admin_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Lo que se anula debe quedar anulado en la misma operación')
  WHERE (NEW.entidad = 'pago'
         AND NOT EXISTS (SELECT 1 FROM pagos WHERE id = NEW.entidad_id AND estado = 'anulado'))
     OR (NEW.entidad = 'estadia'
         AND NOT EXISTS (SELECT 1 FROM estadias WHERE id = NEW.entidad_id AND estado = 'anulada'))
     OR (NEW.entidad = 'suscripcion'
         AND NOT EXISTS (SELECT 1 FROM suscripciones WHERE id = NEW.entidad_id AND estado = 'anulada'));
END;

CREATE TRIGGER anulaciones_inmutables
BEFORE UPDATE ON anulaciones
BEGIN
  SELECT RAISE(ABORT, 'Una anulación no se modifica');
END;
