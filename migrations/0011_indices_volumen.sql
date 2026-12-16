-- Índices para que la operación no se vuelva lenta a medida que crece el historial.
-- Sin ellos, SQLite recorre la tabla completa en cada consulta:
--   pagos(estadia_id): la lista de vehículos dentro, cada entrada y salida, y el disparador
--     que impide cobrar dos veces la misma estadía.
--   estadias(placa, entrada_en): el tipo conocido de una placa mientras se escribe.
--   estadias(turno_entrada_id): el resumen del turno.
--   estadias(suscripcion_id): la revisión de llaves foráneas al vender mensualidades.
-- Solo crea índices: no cambia ningún dato.
CREATE INDEX idx_pagos_estadia ON pagos(estadia_id);
CREATE INDEX idx_estadias_placa ON estadias(placa, entrada_en);
CREATE INDEX idx_estadias_turno_entrada ON estadias(turno_entrada_id);
CREATE INDEX idx_estadias_suscripcion ON estadias(suscripcion_id);
