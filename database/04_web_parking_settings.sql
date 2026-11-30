-- Migración no destructiva, una vez por base de práctica.
BEGIN;
CREATE TABLE IF NOT EXISTS web_parking_settings (
 id_nodo INTEGER PRIMARY KEY REFERENCES nodos_iot(id_nodo),
 configuracion JSONB NOT NULL CHECK (jsonb_typeof(configuracion)='object')
);
REVOKE ALL ON web_parking_settings FROM PUBLIC;
COMMIT;
