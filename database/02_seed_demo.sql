-- Datos mínimos de demostración para el prototipo.
-- Ajustar capacidad, MAC y credenciales cuando se instale el nodo físico.

INSERT INTO zonas_estacionamiento (nombre_zona, capacidad_total, descripcion_ubicacion)
VALUES ('Estacionamiento principal', 40, 'Zona de demostración del prototipo')
ON CONFLICT (nombre_zona) DO NOTHING;

INSERT INTO nodos_iot (
  id_zona,
  codigo_identificador,
  mac_address,
  api_key_hash,
  intervalo_sueno_seg,
  estado_operativo
)
SELECT
  id_zona,
  'ESP32CAM-UPB-01',
  '02:00:00:00:00:01',
  'REEMPLAZAR_CON_HASH_REAL',
  1,
  'activo'
FROM zonas_estacionamiento
WHERE nombre_zona = 'Estacionamiento principal'
ON CONFLICT (codigo_identificador) DO NOTHING;
