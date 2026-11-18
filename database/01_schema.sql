-- ============================================================================
-- PROYECTO: Sistema de monitoreo de estacionamiento universitario (UPB)
-- ARCHIVO: 01_schema.sql (Creación de tablas, restricciones, vista y catálogos)
-- MOTOR: PostgreSQL
-- ============================================================================

-- Limpieza previa por si se necesita recrear la estructura desde cero
DROP VIEW IF EXISTS vista_ocupacion_actual;
DROP TABLE IF EXISTS historial_reportes CASCADE;
DROP TABLE IF EXISTS alertas_nodos CASCADE;
DROP TABLE IF EXISTS registros_monitoreo CASCADE;
DROP TABLE IF EXISTS nodos_iot CASCADE;
DROP TABLE IF EXISTS zonas_estacionamiento CASCADE;
DROP TABLE IF EXISTS bitacora_accesos CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;
DROP TABLE IF EXISTS permisos_perfil CASCADE;
DROP TABLE IF EXISTS modulos CASCADE;
DROP TABLE IF EXISTS perfiles CASCADE;

-- 1. Tabla: perfiles
CREATE TABLE perfiles (
    id_perfil SERIAL PRIMARY KEY,
    nombre_perfil VARCHAR(50) UNIQUE NOT NULL,
    descripcion TEXT
);

-- 2. Tabla: modulos
CREATE TABLE modulos (
    id_modulo SERIAL PRIMARY KEY,
    nombre_modulo VARCHAR(50) UNIQUE NOT NULL,
    ruta_ui VARCHAR(100) NOT NULL
);

-- 3. Tabla: permisos_perfil (Relación N:M entre perfiles y módulos)
CREATE TABLE permisos_perfil (
    id_perfil INTEGER NOT NULL,
    id_modulo INTEGER NOT NULL,
    puede_ver BOOLEAN DEFAULT true NOT NULL,
    puede_crear BOOLEAN DEFAULT false NOT NULL,
    puede_editar BOOLEAN DEFAULT false NOT NULL,
    puede_eliminar BOOLEAN DEFAULT false NOT NULL,
    PRIMARY KEY (id_perfil, id_modulo),
    CONSTRAINT fk_permisos_perfil FOREIGN KEY (id_perfil) 
        REFERENCES perfiles (id_perfil) ON DELETE CASCADE,
    CONSTRAINT fk_permisos_modulo FOREIGN KEY (id_modulo) 
        REFERENCES modulos (id_modulo) ON DELETE CASCADE
);

-- 4. Tabla: usuarios
CREATE TABLE usuarios (
    id_usuario SERIAL PRIMARY KEY,
    id_perfil INTEGER NOT NULL,
    nombre_completo VARCHAR(120) NOT NULL,
    correo VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    activo BOOLEAN DEFAULT true NOT NULL,
    fecha_registro TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT fk_usuarios_perfil FOREIGN KEY (id_perfil) 
        REFERENCES perfiles (id_perfil) ON DELETE RESTRICT
);

-- 5. Tabla: bitacora_accesos
CREATE TABLE bitacora_accesos (
    id_acceso BIGSERIAL PRIMARY KEY,
    id_usuario INTEGER NOT NULL,
    direccion_ip INET NOT NULL,
    exitoso BOOLEAN NOT NULL,
    fecha_intento TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT fk_bitacora_usuario FOREIGN KEY (id_usuario) 
        REFERENCES usuarios (id_usuario) ON DELETE CASCADE
);

-- 6. Tabla: zonas_estacionamiento
CREATE TABLE zonas_estacionamiento (
    id_zona SERIAL PRIMARY KEY,
    nombre_zona VARCHAR(80) UNIQUE NOT NULL,
    capacidad_total SMALLINT NOT NULL CHECK (capacidad_total > 0),
    descripcion_ubicacion TEXT,
    activa BOOLEAN DEFAULT true NOT NULL
);

-- 7. Tabla: nodos_iot
CREATE TABLE nodos_iot (
    id_nodo SERIAL PRIMARY KEY,
    id_zona INTEGER NOT NULL,
    codigo_identificador VARCHAR(30) UNIQUE NOT NULL,
    mac_address MACADDR UNIQUE NOT NULL,
    api_key_hash VARCHAR(255) NOT NULL,
    intervalo_sueno_seg INTEGER DEFAULT 300 NOT NULL CHECK (intervalo_sueno_seg > 0),
    estado_operativo VARCHAR(20) NOT NULL CHECK (estado_operativo IN ('activo', 'inactivo', 'mantenimiento')),
    fecha_instalacion DATE NOT NULL DEFAULT CURRENT_DATE,
    CONSTRAINT fk_nodos_zona FOREIGN KEY (id_zona) 
        REFERENCES zonas_estacionamiento (id_zona) ON DELETE RESTRICT
);

-- 8. Tabla: registros_monitoreo
CREATE TABLE registros_monitoreo (
    id_registro BIGSERIAL PRIMARY KEY,
    id_nodo INTEGER NOT NULL,
    vehiculos_detectados SMALLINT NOT NULL CHECK (vehiculos_detectados >= 0),
    confianza_ia_promedio NUMERIC(4,3) NOT NULL CHECK (confianza_ia_promedio >= 0 AND confianza_ia_promedio <= 1),
    tiempo_inferencia_ms INTEGER NOT NULL CHECK (tiempo_inferencia_ms > 0),
    voltaje_bateria NUMERIC(3,2) NOT NULL CHECK (voltaje_bateria >= 0 AND voltaje_bateria <= 5.00),
    rssi_wifi SMALLINT NOT NULL CHECK (rssi_wifi <= 0),
    ruta_imagen_temp VARCHAR(255),
    fecha_captura TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT fk_registros_nodo FOREIGN KEY (id_nodo) 
        REFERENCES nodos_iot (id_nodo) ON DELETE CASCADE
);

-- 9. Tabla: alertas_nodos
CREATE TABLE alertas_nodos (
    id_alerta BIGSERIAL PRIMARY KEY,
    id_nodo INTEGER NOT NULL,
    tipo_alerta VARCHAR(30) NOT NULL CHECK (tipo_alerta IN ('bateria_baja', 'desconexion', 'error_camara', 'sobrecupo', 'senal_debil')),
    descripcion TEXT NOT NULL,
    atendida BOOLEAN DEFAULT false NOT NULL,
    fecha_alerta TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT fk_alertas_nodo FOREIGN KEY (id_nodo) 
        REFERENCES nodos_iot (id_nodo) ON DELETE CASCADE
);

-- 10. Tabla: historial_reportes
CREATE TABLE historial_reportes (
    id_reporte SERIAL PRIMARY KEY,
    id_usuario INTEGER NOT NULL,
    id_zona INTEGER,
    tipo_reporte VARCHAR(40) NOT NULL CHECK (tipo_reporte IN ('ocupacion_diaria', 'horas_pico', 'salud_baterias', 'incidencias_nodos')),
    fecha_inicio_rango TIMESTAMPTZ NOT NULL,
    fecha_fin_rango TIMESTAMPTZ NOT NULL,
    formato_exportacion VARCHAR(10) NOT NULL CHECK (formato_exportacion IN ('PDF', 'CSV')),
    fecha_generacion TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT chk_rango_fechas CHECK (fecha_fin_rango >= fecha_inicio_rango),
    CONSTRAINT fk_reportes_usuario FOREIGN KEY (id_usuario) 
        REFERENCES usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_reportes_zona FOREIGN KEY (id_zona) 
        REFERENCES zonas_estacionamiento (id_zona) ON DELETE SET NULL
);

-- ============================================================================
-- VISTA DINÁMICA (3FN): Estado actual de ocupación por zona
-- ============================================================================
CREATE VIEW vista_ocupacion_actual AS
SELECT 
    z.id_zona,
    z.nombre_zona,
    z.capacidad_total,
    n.codigo_identificador AS nodo_asignado,
    r.vehiculos_detectados,
    GREATEST(z.capacidad_total - r.vehiculos_detectados, 0) AS cajones_libres,
    ROUND((r.vehiculos_detectados::NUMERIC / z.capacidad_total) * 100, 1) AS porcentaje_ocupacion,
    r.fecha_captura AS ultima_actualizacion
FROM zonas_estacionamiento z
JOIN nodos_iot n ON z.id_zona = n.id_zona
JOIN LATERAL (
    SELECT vehiculos_detectados, fecha_captura
    FROM registros_monitoreo rm
    WHERE rm.id_nodo = n.id_nodo
    ORDER BY rm.fecha_captura DESC
    LIMIT 1
) r ON true
WHERE z.activa = true;

-- ============================================================================
-- CATÁLOGOS BASE DEL SISTEMA (Comunes para todos los integrantes)
-- Se incluyen en el DDL con ON CONFLICT para evitar duplicidades
-- ============================================================================
INSERT INTO perfiles (nombre_perfil, descripcion) VALUES
('Administrador', 'Control total de usuarios, zonas, nodos IoT y configuración del sistema'),
('Operador', 'Personal de vigilancia con permisos de monitoreo, atención de alertas y reportes'),
('Consulta', 'Comunidad universitaria (estudiantes y docentes) con visualización de disponibilidad')
ON CONFLICT (nombre_perfil) DO NOTHING;

INSERT INTO modulos (nombre_modulo, ruta_ui) VALUES
('Dashboard en Tiempo Real', '/dashboard'),
('Catálogo de Zonas y Nodos', '/infraestructura'),
('Alertas y Salud de Hardware', '/alertas'),
('Estadísticas y Reportes', '/reportes'),
('Gestión de Usuarios y Roles', '/usuarios')
ON CONFLICT (nombre_modulo) DO NOTHING;

INSERT INTO permisos_perfil (id_perfil, id_modulo, puede_ver, puede_crear, puede_editar, puede_eliminar)
SELECT p.id_perfil, m.id_modulo, true, true, true, true
FROM perfiles p CROSS JOIN modulos m WHERE p.nombre_perfil = 'Administrador'
ON CONFLICT DO NOTHING;

INSERT INTO permisos_perfil (id_perfil, id_modulo, puede_ver, puede_crear, puede_editar, puede_eliminar)
SELECT p.id_perfil, m.id_modulo, true, 
       (m.nombre_modulo IN ('Estadísticas y Reportes')), 
       (m.nombre_modulo IN ('Alertas y Salud de Hardware')), 
       false
FROM perfiles p CROSS JOIN modulos m WHERE p.nombre_perfil = 'Operador'
ON CONFLICT DO NOTHING;

INSERT INTO permisos_perfil (id_perfil, id_modulo, puede_ver, puede_crear, puede_editar, puede_eliminar)
SELECT p.id_perfil, m.id_modulo, (m.nombre_modulo = 'Dashboard en Tiempo Real'), false, false, false
FROM perfiles p CROSS JOIN modulos m WHERE p.nombre_perfil = 'Consulta'
ON CONFLICT DO NOTHING;