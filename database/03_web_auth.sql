-- Migración no destructiva. Ejecutar una vez en la base de práctica, como propietario.
BEGIN;
CREATE TABLE IF NOT EXISTS web_auth_state (
  id SMALLINT PRIMARY KEY CHECK (id=1),
  estado JSONB NOT NULL CHECK (jsonb_typeof(estado)='object')
);
INSERT INTO web_auth_state(id,estado) VALUES (1,'{"initialized":false,"accounts":{},"users":[]}'::jsonb) ON CONFLICT (id) DO NOTHING;
REVOKE ALL ON web_auth_state FROM PUBLIC;
COMMIT;
