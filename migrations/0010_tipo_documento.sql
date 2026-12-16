-- Tipo de documento del cliente, con los códigos de la DIAN. Los clientes que ya existían
-- quedan con cédula de ciudadanía, que es lo que se usaba.
ALTER TABLE clientes ADD COLUMN tipo_documento TEXT NOT NULL DEFAULT 'CC'
  CHECK (tipo_documento IN ('CC', 'CE', 'NIT', 'PA', 'PPT', 'TI'));
