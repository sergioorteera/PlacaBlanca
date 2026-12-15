-- Módulo 4: mensualidades.
--
-- Una suscripción se vende con el valor y los días de su plan, para un vehículo del mismo
-- tipo, sin cruzarse con otra del mismo vehículo. Después de vendida no se modifica: solo
-- el administrador la anula. El pago de una mensualidad es igual a su valor y es uno solo.

CREATE INDEX idx_vehiculos_cliente ON vehiculos(cliente_id);
CREATE INDEX idx_suscripciones_fin ON suscripciones(estado, fin);
CREATE INDEX idx_pagos_suscripcion ON pagos(suscripcion_id);

CREATE TRIGGER suscripciones_vender
BEFORE INSERT ON suscripciones
BEGIN
  SELECT RAISE(ABORT, 'Una mensualidad nueva debe quedar vigente') WHERE NEW.estado <> 'vigente';
  SELECT RAISE(ABORT, 'El plan no existe o está inactivo')
  WHERE NOT EXISTS (SELECT 1 FROM planes_mensualidad WHERE id = NEW.plan_id AND activo = 1);
  SELECT RAISE(ABORT, 'El valor de la mensualidad debe ser el del plan')
  WHERE NEW.valor IS NOT (SELECT valor FROM planes_mensualidad WHERE id = NEW.plan_id);
  SELECT RAISE(ABORT, 'El plan no corresponde al tipo del vehículo')
  WHERE (SELECT tipo_vehiculo_id FROM planes_mensualidad WHERE id = NEW.plan_id)
     IS NOT (SELECT tipo_vehiculo_id FROM vehiculos WHERE id = NEW.vehiculo_id);
  SELECT RAISE(ABORT, 'El vehículo no pertenece al cliente')
  WHERE (SELECT cliente_id FROM vehiculos WHERE id = NEW.vehiculo_id) IS NOT NEW.cliente_id;
  SELECT RAISE(ABORT, 'Las fechas no corresponden a los días del plan')
  WHERE substr(NEW.inicio, 12) <> '00:00:00' || substr(NEW.inicio, 20)
     OR substr(NEW.fin, 11) <> substr(NEW.inicio, 11)
     OR date(substr(NEW.inicio, 1, 10),
             '+' || (SELECT dias FROM planes_mensualidad WHERE id = NEW.plan_id) || ' days')
        <> substr(NEW.fin, 1, 10);
  SELECT RAISE(ABORT, 'El vehículo ya tiene una mensualidad en esas fechas')
  WHERE EXISTS (
    SELECT 1 FROM suscripciones
    WHERE vehiculo_id = NEW.vehiculo_id AND estado <> 'anulada'
      AND inicio < NEW.fin AND fin > NEW.inicio
  );
END;

CREATE TRIGGER suscripciones_modificar
BEFORE UPDATE ON suscripciones
BEGIN
  SELECT RAISE(ABORT, 'Una mensualidad vendida solo puede anularse')
  WHERE OLD.estado = 'anulada' OR NEW.estado <> 'anulada'
     OR NEW.cliente_id IS NOT OLD.cliente_id OR NEW.vehiculo_id IS NOT OLD.vehiculo_id
     OR NEW.plan_id IS NOT OLD.plan_id OR NEW.inicio IS NOT OLD.inicio
     OR NEW.fin IS NOT OLD.fin OR NEW.valor IS NOT OLD.valor;
  SELECT RAISE(ABORT, 'Solo el administrador puede anular')
  WHERE rol_sesion() IS NOT NULL AND rol_sesion() <> 'admin';
END;

-- La cobertura pagada es de una placa y un tipo: no se puede pasar a otro vehículo.
CREATE TRIGGER vehiculos_con_mensualidad
BEFORE UPDATE OF placa, tipo_vehiculo_id ON vehiculos
WHEN (NEW.placa IS NOT OLD.placa OR NEW.tipo_vehiculo_id IS NOT OLD.tipo_vehiculo_id)
  AND EXISTS (SELECT 1 FROM suscripciones WHERE vehiculo_id = OLD.id AND estado <> 'anulada')
BEGIN
  SELECT RAISE(ABORT, 'La placa y el tipo de un vehículo con mensualidad no se pueden cambiar');
END;

CREATE TRIGGER pagos_mensualidad
BEFORE INSERT ON pagos
WHEN NEW.suscripcion_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'El pago no corresponde al valor de la mensualidad')
  WHERE NOT EXISTS (
    SELECT 1 FROM suscripciones WHERE id = NEW.suscripcion_id AND estado = 'vigente' AND valor = NEW.valor
  );
  SELECT RAISE(ABORT, 'La mensualidad ya tiene un pago')
  WHERE EXISTS (SELECT 1 FROM pagos WHERE suscripcion_id = NEW.suscripcion_id AND estado = 'valido');
END;
