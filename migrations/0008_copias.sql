-- Módulo 7: carpeta adicional para las copias de seguridad (una memoria USB o una carpeta
-- sincronizada con la nube). Vacío: solo se guardan en la carpeta de la aplicación.
ALTER TABLE parqueadero ADD COLUMN carpeta_copias TEXT NOT NULL DEFAULT '';
