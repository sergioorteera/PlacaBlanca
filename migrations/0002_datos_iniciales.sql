-- Datos iniciales que toda instalación necesita.
-- El asistente de primera instalación (módulo 7) y la configuración (módulo 2) los ajustan.

INSERT INTO parqueadero (id, nombre) VALUES
  ('01a276ff-b800-782d-83a8-448adcf8fdfe', 'Mi parqueadero');

INSERT INTO tipos_vehiculo (id, nombre, cupos) VALUES
  ('01a276ff-b801-71ec-8182-86d958b40bbb', 'Carro', 0),
  ('01a276ff-b802-7a75-94ce-5cda2c7214e3', 'Moto', 0),
  ('01a276ff-b803-7343-a02f-9d9afc956624', 'Bicicleta', 0);

INSERT INTO medios_pago (id, nombre, es_efectivo) VALUES
  ('01a276ff-b804-7167-ab08-1343b71759ab', 'Efectivo', 1),
  ('01a276ff-b805-7722-8d52-0ba339d3fe74', 'Nequi', 0),
  ('01a276ff-b806-753d-a164-466439eee8cf', 'Daviplata', 0),
  ('01a276ff-b807-74ce-a259-e089f40e8cf4', 'Tarjeta', 0);

INSERT INTO categorias_gasto (id, nombre) VALUES
  ('01a276ff-b808-78eb-9b2a-e334ade8f492', 'Nómina'),
  ('01a276ff-b809-7f67-bf0e-ff856b766aa3', 'Arriendo'),
  ('01a276ff-b80a-722b-a539-f7f87dc9718f', 'Servicios'),
  ('01a276ff-b80b-751f-9c8d-19b97772e651', 'Mantenimiento'),
  ('01a276ff-b80c-7893-a16c-c1697a0b5844', 'Otros');

INSERT INTO consecutivos (nombre, prefijo, siguiente) VALUES
  ('tiquete', 'T', 1),
  ('recibo',  'R', 1),
  ('cierre',  'C', 1);
