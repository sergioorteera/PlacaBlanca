-- Módulo 6: contabilidad y reportes.
--
-- Gastos con estado (se anulan, no se borran). Un gasto pagado con el efectivo del cajón
-- lleva el turno y resta del efectivo esperado al cerrarlo; los demás (pagados desde la caja
-- fuerte, el banco, etc.) los registra el administrador sin turno.

ALTER TABLE gastos ADD COLUMN estado TEXT NOT NULL DEFAULT 'valido'
  CHECK (estado IN ('valido', 'anulado'));
CREATE INDEX idx_gastos_turno ON gastos(turno_id);

CREATE TRIGGER gastos_registrar
BEFORE INSERT ON gastos
WHEN usuario_sesion() IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'El gasto debe quedar a nombre de quien lo registra')
  WHERE NEW.usuario_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Escriba la descripción del gasto') WHERE length(trim(NEW.descripcion)) = 0;
  SELECT RAISE(ABORT, 'El valor del gasto debe ser mayor que cero') WHERE NEW.valor <= 0;
  SELECT RAISE(ABORT, 'Un gasto nuevo no puede estar anulado') WHERE NEW.estado <> 'valido';
  SELECT RAISE(ABORT, 'La categoría del gasto no está activa')
  WHERE NOT EXISTS (SELECT 1 FROM categorias_gasto WHERE id = NEW.categoria_id AND activo = 1);
  -- Sin turno solo registra el administrador; del cajón sale solo efectivo del turno propio.
  SELECT RAISE(ABORT, 'Los gastos que no salen del cajón los registra el administrador')
  WHERE NEW.turno_id IS NULL AND rol_sesion() IS NOT 'admin';
  SELECT RAISE(ABORT, 'Abra un turno antes de pagar un gasto con el efectivo del cajón')
  WHERE NEW.turno_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM turnos WHERE id = NEW.turno_id AND estado = 'abierto' AND usuario_id = usuario_sesion()
  );
  SELECT RAISE(ABORT, 'Un gasto del cajón se paga en efectivo')
  WHERE NEW.turno_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM medios_pago WHERE id = NEW.medio_pago_id AND es_efectivo = 1);
END;

CREATE TRIGGER gastos_modificar
BEFORE UPDATE ON gastos
BEGIN
  SELECT RAISE(ABORT, 'Un gasto no se modifica: anúlelo y regístrelo de nuevo')
  WHERE NEW.estado IS OLD.estado OR OLD.estado = 'anulado'
     OR NEW.fecha IS NOT OLD.fecha OR NEW.descripcion IS NOT OLD.descripcion
     OR NEW.valor IS NOT OLD.valor OR NEW.soporte IS NOT OLD.soporte
     OR NEW.categoria_id IS NOT OLD.categoria_id OR NEW.medio_pago_id IS NOT OLD.medio_pago_id
     OR NEW.usuario_id IS NOT OLD.usuario_id OR NEW.turno_id IS NOT OLD.turno_id;
  SELECT RAISE(ABORT, 'Solo el administrador puede anular')
  WHERE rol_sesion() IS NOT NULL AND rol_sesion() <> 'admin';
  SELECT RAISE(ABORT, 'El gasto es de un turno ya cerrado: no se puede anular')
  WHERE EXISTS (SELECT 1 FROM turnos WHERE id = OLD.turno_id AND estado = 'cerrado');
END;

-- Los gastos del cajón restan del efectivo esperado.
DROP TRIGGER turnos_modificar;
CREATE TRIGGER turnos_modificar
BEFORE UPDATE ON turnos
BEGIN
  SELECT RAISE(ABORT, 'El turno ya está cerrado') WHERE OLD.estado = 'cerrado';
  -- El administrador puede cerrar el turno que un cajero dejó abierto.
  SELECT RAISE(ABORT, 'Solo quien abrió el turno o el administrador pueden cerrarlo')
  WHERE usuario_sesion() IS NOT NULL AND OLD.usuario_id IS NOT usuario_sesion()
    AND rol_sesion() IS NOT 'admin';
  SELECT RAISE(ABORT, 'Los datos de apertura del turno no se pueden cambiar')
  WHERE NEW.usuario_id IS NOT OLD.usuario_id
     OR NEW.abierto_en IS NOT OLD.abierto_en
     OR NEW.base_inicial IS NOT OLD.base_inicial;
  SELECT RAISE(ABORT, 'Un turno cerrado necesita la hora y el efectivo contado')
  WHERE NEW.estado = 'cerrado'
    AND (NEW.cerrado_en IS NULL OR NEW.efectivo_contado IS NULL OR NEW.efectivo_esperado IS NULL);
  -- El esperado lo calcula la base: base inicial + pagos en efectivo + ingresos - retiros
  -- - gastos pagados del cajón.
  SELECT RAISE(ABORT, 'El efectivo esperado no coincide con los pagos del turno')
  WHERE NEW.estado = 'cerrado' AND (
    NEW.efectivo_esperado IS NOT (
      OLD.base_inicial
      + coalesce((SELECT sum(p.valor) FROM pagos p JOIN medios_pago m ON m.id = p.medio_pago_id
                  WHERE p.turno_id = OLD.id AND p.estado = 'valido' AND m.es_efectivo = 1), 0)
      + coalesce((SELECT sum(CASE mc.tipo WHEN 'ingreso' THEN mc.valor ELSE -mc.valor END)
                  FROM movimientos_caja mc WHERE mc.turno_id = OLD.id), 0)
      - coalesce((SELECT sum(g.valor) FROM gastos g
                  WHERE g.turno_id = OLD.id AND g.estado = 'valido'), 0)
    )
    OR NEW.diferencia IS NOT NEW.efectivo_contado - NEW.efectivo_esperado
  );
END;

-- Los reportes no cuentan gastos anulados.
DROP VIEW v_resultado_mensual;
DROP VIEW v_egresos;
CREATE VIEW v_egresos AS
SELECT g.id, g.fecha, substr(g.fecha, 1, 7) AS mes, g.descripcion, g.valor,
       g.categoria_id, c.nombre AS categoria, g.medio_pago_id, g.turno_id, g.usuario_id
FROM gastos g
JOIN categorias_gasto c ON c.id = g.categoria_id
WHERE g.estado = 'valido';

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

-- Las anulaciones de gastos quedan registradas como las demás.
CREATE TABLE anulaciones_nueva (
  id                TEXT PRIMARY KEY,
  entidad           TEXT NOT NULL CHECK (entidad IN ('pago', 'estadia', 'suscripcion', 'gasto')),
  entidad_id        TEXT NOT NULL,
  motivo            TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  fecha             TEXT NOT NULL,
  usuario_admin_id  TEXT NOT NULL REFERENCES usuarios(id),
  solicitante_id    TEXT REFERENCES usuarios(id)
);
INSERT INTO anulaciones_nueva SELECT id, entidad, entidad_id, motivo, fecha, usuario_admin_id, solicitante_id
  FROM anulaciones;
DROP TABLE anulaciones;
ALTER TABLE anulaciones_nueva RENAME TO anulaciones;
CREATE UNIQUE INDEX ux_anulaciones_entidad ON anulaciones(entidad, entidad_id);
CREATE INDEX idx_anulaciones_fecha ON anulaciones(fecha);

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
         AND NOT EXISTS (SELECT 1 FROM suscripciones WHERE id = NEW.entidad_id AND estado = 'anulada'))
     OR (NEW.entidad = 'gasto'
         AND NOT EXISTS (SELECT 1 FROM gastos WHERE id = NEW.entidad_id AND estado = 'anulado'));
  -- Un turno cerrado ya cuadró su caja: lo devuelto después sale como retiro del turno actual.
  SELECT RAISE(ABORT, 'El recibo es de un turno ya cerrado. Registre la devolución como un retiro de caja')
  WHERE NEW.entidad = 'pago'
    AND EXISTS (SELECT 1 FROM pagos p JOIN turnos t ON t.id = p.turno_id
                WHERE p.id = NEW.entidad_id AND t.estado = 'cerrado');
  -- No queda una estadía o mensualidad anulada con su pago todavía válido.
  SELECT RAISE(ABORT, 'Lo que se anula tiene un pago válido. Búsquelo de nuevo y vuelva a intentar')
  WHERE (NEW.entidad = 'estadia'
         AND EXISTS (SELECT 1 FROM pagos WHERE estadia_id = NEW.entidad_id AND estado = 'valido'))
     OR (NEW.entidad = 'suscripcion'
         AND EXISTS (SELECT 1 FROM pagos WHERE suscripcion_id = NEW.entidad_id AND estado = 'valido'));
END;

CREATE TRIGGER anulaciones_inmutables
BEFORE UPDATE ON anulaciones
BEGIN
  SELECT RAISE(ABORT, 'Una anulación no se modifica');
END;
