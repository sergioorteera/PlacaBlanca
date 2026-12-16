-- Módulo 7: asistente de primer uso. Las instalaciones que ya tienen usuarios lo dan por hecho.
ALTER TABLE parqueadero ADD COLUMN asistente_completado INTEGER NOT NULL DEFAULT 0
  CHECK (asistente_completado IN (0, 1));
UPDATE parqueadero SET asistente_completado = 1 WHERE EXISTS (SELECT 1 FROM usuarios);
