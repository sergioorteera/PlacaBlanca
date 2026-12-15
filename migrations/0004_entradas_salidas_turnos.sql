-- Módulo 3: entradas, salidas, cobro y turnos.
--
-- Los disparadores son la última línea de defensa: aunque una sentencia llegue armada a
-- mano, la base no acepta datos a nombre de otro usuario, fuera de un turno abierto ni
-- cambios sobre lo que ya se cobró, y solo el administrador anula. usuario_sesion() y
-- rol_sesion() las registra la capa nativa con quien hace la transacción; fuera de una
-- transacción de la app valen NULL y no se exigen.

-- Número del cierre impreso (C000001) y efectivo recibido para calcular el cambio.
ALTER TABLE turnos ADD COLUMN consecutivo_cierre TEXT;
CREATE UNIQUE INDEX ux_turnos_consecutivo_cierre ON turnos(consecutivo_cierre)
  WHERE consecutivo_cierre IS NOT NULL;
ALTER TABLE pagos ADD COLUMN recibido INTEGER CHECK (recibido IS NULL OR recibido >= valor);

CREATE INDEX idx_estadias_turno_salida ON estadias(turno_salida_id);
CREATE INDEX idx_estadias_estado ON estadias(estado, entrada_en);

-- ---------- Turnos ----------

CREATE TRIGGER turnos_abrir
BEFORE INSERT ON turnos
WHEN usuario_sesion() IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'El turno debe quedar a nombre de quien lo abre')
  WHERE NEW.usuario_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Un turno nuevo empieza abierto')
  WHERE NEW.estado <> 'abierto' OR NEW.cerrado_en IS NOT NULL;
END;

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
  -- El esperado lo calcula la base: base inicial + pagos en efectivo + ingresos - retiros.
  SELECT RAISE(ABORT, 'El efectivo esperado no coincide con los pagos del turno')
  WHERE NEW.estado = 'cerrado' AND (
    NEW.efectivo_esperado IS NOT (
      OLD.base_inicial
      + coalesce((SELECT sum(p.valor) FROM pagos p JOIN medios_pago m ON m.id = p.medio_pago_id
                  WHERE p.turno_id = OLD.id AND p.estado = 'valido' AND m.es_efectivo = 1), 0)
      + coalesce((SELECT sum(CASE mc.tipo WHEN 'ingreso' THEN mc.valor ELSE -mc.valor END)
                  FROM movimientos_caja mc WHERE mc.turno_id = OLD.id), 0)
    )
    OR NEW.diferencia IS NOT NEW.efectivo_contado - NEW.efectivo_esperado
  );
END;

-- ---------- Estadías ----------

CREATE TRIGGER estadias_entrada
BEFORE INSERT ON estadias
BEGIN
  SELECT RAISE(ABORT, 'Una estadía nueva empieza abierta y sin salida')
  WHERE NEW.estado <> 'abierta' OR NEW.salida_en IS NOT NULL OR NEW.valor IS NOT NULL;
  SELECT RAISE(ABORT, 'La entrada debe quedar a nombre de quien la registra')
  WHERE usuario_sesion() IS NOT NULL AND NEW.usuario_entrada_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Abra un turno antes de registrar entradas')
  WHERE usuario_sesion() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM turnos
    WHERE id = NEW.turno_entrada_id AND estado = 'abierto' AND usuario_id = usuario_sesion()
  );
END;

CREATE TRIGGER estadias_modificar
BEFORE UPDATE ON estadias
BEGIN
  SELECT RAISE(ABORT, 'La estadía ya tiene salida registrada')
  WHERE OLD.estado = 'cerrada' AND NEW.estado = 'cerrada';
  SELECT RAISE(ABORT, 'La estadía está anulada') WHERE OLD.estado = 'anulada';
  SELECT RAISE(ABORT, 'Solo el administrador puede anular')
  WHERE NEW.estado = 'anulada' AND rol_sesion() IS NOT NULL AND rol_sesion() <> 'admin';
  SELECT RAISE(ABORT, 'El tiquete y la hora de entrada no se pueden cambiar')
  WHERE NEW.consecutivo IS NOT OLD.consecutivo OR NEW.entrada_en IS NOT OLD.entrada_en
     OR NEW.turno_entrada_id IS NOT OLD.turno_entrada_id
     OR NEW.usuario_entrada_id IS NOT OLD.usuario_entrada_id;
  -- Al anular una estadía cobrada solo cambia su estado.
  SELECT RAISE(ABORT, 'Una estadía cobrada solo puede anularse')
  WHERE OLD.estado = 'cerrada' AND (
    NEW.estado <> 'anulada' OR NEW.salida_en IS NOT OLD.salida_en OR NEW.valor IS NOT OLD.valor
    OR NEW.minutos IS NOT OLD.minutos OR NEW.detalle_cobro IS NOT OLD.detalle_cobro
    OR NEW.placa IS NOT OLD.placa OR NEW.tipo_vehiculo_id IS NOT OLD.tipo_vehiculo_id
    OR NEW.turno_salida_id IS NOT OLD.turno_salida_id
    OR NEW.usuario_salida_id IS NOT OLD.usuario_salida_id
  );
  SELECT RAISE(ABORT, 'La salida debe quedar a nombre de quien la registra')
  WHERE OLD.estado = 'abierta' AND NEW.estado = 'cerrada'
    AND usuario_sesion() IS NOT NULL AND NEW.usuario_salida_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Abra un turno antes de registrar salidas')
  WHERE OLD.estado = 'abierta' AND NEW.estado = 'cerrada' AND usuario_sesion() IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM turnos
      WHERE id = NEW.turno_salida_id AND estado = 'abierto' AND usuario_id = usuario_sesion()
    );
  SELECT RAISE(ABORT, 'La salida no puede ser anterior a la entrada')
  WHERE NEW.estado = 'cerrada' AND NEW.salida_en < NEW.entrada_en;
END;

-- ---------- Pagos ----------

CREATE TRIGGER pagos_registrar
BEFORE INSERT ON pagos
BEGIN
  SELECT RAISE(ABORT, 'Un pago nuevo debe ser válido') WHERE NEW.estado <> 'valido';
  SELECT RAISE(ABORT, 'El pago debe quedar a nombre de quien lo recibe')
  WHERE usuario_sesion() IS NOT NULL AND NEW.usuario_id IS NOT usuario_sesion();
  SELECT RAISE(ABORT, 'Abra un turno antes de recibir pagos')
  WHERE usuario_sesion() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM turnos
    WHERE id = NEW.turno_id AND estado = 'abierto' AND usuario_id = usuario_sesion()
  );
  SELECT RAISE(ABORT, 'El pago no corresponde al cobro de la estadía')
  WHERE NEW.estadia_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM estadias WHERE id = NEW.estadia_id AND estado = 'cerrada' AND valor = NEW.valor
  );
  SELECT RAISE(ABORT, 'La estadía ya tiene un pago')
  WHERE NEW.estadia_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM pagos WHERE estadia_id = NEW.estadia_id AND estado = 'valido'
  );
END;

CREATE TRIGGER pagos_modificar
BEFORE UPDATE ON pagos
BEGIN
  SELECT RAISE(ABORT, 'Solo el administrador puede anular')
  WHERE rol_sesion() IS NOT NULL AND rol_sesion() <> 'admin';
  SELECT RAISE(ABORT, 'Un pago solo puede anularse; no se modifica')
  WHERE OLD.estado <> 'valido' OR NEW.estado <> 'anulado'
     OR NEW.consecutivo_recibo IS NOT OLD.consecutivo_recibo OR NEW.fecha IS NOT OLD.fecha
     OR NEW.concepto IS NOT OLD.concepto OR NEW.valor IS NOT OLD.valor
     OR NEW.turno_id IS NOT OLD.turno_id OR NEW.usuario_id IS NOT OLD.usuario_id
     OR NEW.medio_pago_id IS NOT OLD.medio_pago_id OR NEW.estadia_id IS NOT OLD.estadia_id
     OR NEW.suscripcion_id IS NOT OLD.suscripcion_id OR NEW.recibido IS NOT OLD.recibido;
END;
