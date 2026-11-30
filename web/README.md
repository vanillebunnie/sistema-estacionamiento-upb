# Actividades 3.5 y 3.7 — Monitoreo web compartido

La aplicación web pública y la administración usan un único servidor y una única instancia de ParkingSensorSimulator (Act. 3.3). No es necesario ejecutar por separado simulator/src/server.js ni Electron. La consulta pública nunca recibe telemetría técnica, contraseñas o imágenes.

## Ejecutar

Requisito recomendado: Node.js 22 (mínimo 20.12 por process.loadEnvFile).

Desde la raíz:

    cd simulator
    npm install
    cd ..
    cp web/.env.example web/.env
    nano web/.env

Configura ADMIN_EMAIL con tu correo de administración y ADMIN_PASSWORD con una contraseña privada de al menos 12 caracteres. No hay contraseña predeterminada. Guarda el archivo y ejecuta:

    node web/server.mjs

- Consulta: http://localhost:8788/
- Administración: http://localhost:8788/admin

Se puede probar sin BD. La interfaz indica claramente «Demostración en memoria» y los datos se pierden al terminar el proceso. La cuenta inicial de entorno sirve para configurar la primera cuenta de BD. Las cuentas nuevas tienen contraseñas scrypt; las cuentas antiguas con hashes de otro formato requieren una migración de contraseña y no se autentican automáticamente. No se almacenan contraseñas de texto plano en las tablas.

## PostgreSQL de la universidad

Copia la DATABASE_URL real de simulator/.env a web/.env (si contiene caracteres especiales, codifica los del usuario/contraseña en la URL). Revisa NODE_DB_ID con una consulta a nodos_iot. Selecciona solo el nodo de práctica de tu propia base. No ejecutes 01_schema.sql sobre la base existente: contiene DROP. No es necesaria una migración para esta versión.

El backend inserta en registros_monitoreo y consulta el historial del nodo configurado. Los controles actualizan estado_operativo e intervalo_sueno_seg del nodo seleccionado; detener o mantener pausa las inserciones, reanudar las continúa. El reinicio simulado dura 2.5 s y conserva los registros anteriores. Los estados de mantenimiento, pausa y reinicio se reflejan en la vista pública, que oculta las cantidades y los estados individuales no confirmados. La configuración de frecuencia se puede cambiar durante la ejecución y se guarda también en el nodo; al reiniciar el proceso se utiliza el intervalo de .env. La base debe estar accesible y el usuario debe tener permisos de SELECT/INSERT/UPDATE correspondientes. No ejecutes dos simuladores que escriban al mismo nodo simultáneamente.

Si te conectas al servidor con SSH, puedes ejecutar el servidor web allí y usar un túnel SSH al puerto 8788 (localhost). No abras PostgreSQL ni el servidor anterior 8787 a Internet. Para acceso móvil en una red de confianza, WEB_HOST=0.0.0.0; no ingreses credenciales administrativas a través de redes no confiables sin HTTPS. Para producción se requiere HTTPS y COOKIE_SECURE=1.

## Módulos y alcance

- Login/logout con cookie HttpOnly, sesión de 8 h, limitación de intentos y autorización de API. Administrador gestiona configuración, usuarios y controles; operador consulta y atiende alertas; consulta pública sin login.
- Dashboard y telemetría; estado operativo y 35 posiciones, 28 de uso general. Los estados individuales son ilustrativos y no se derivan de posiciones reales.
- Historial filtrado por fecha del nodo configurado (hasta 500 lecturas) y movimientos por cajón de la sesión.
- Catálogo de zonas y nodos existentes, plano fijo y configuración del nodo seleccionado. No permite crear o eliminar infraestructura en esta fase.
- Alertas por batería y Wi-Fi simuladas, atención de incidencias; no hay sensor físico ni comando de reinicio físico todavía.
- Estadísticas sobre lecturas consultadas y CSV / impresión a PDF.
- Gestión de cuentas (crear, asignar perfil inicial, activar/desactivar), bitácora de acceso de cuentas de BD y acciones en memoria.
- Preferencias claro/oscuro, frecuencia, umbrales y aviso público. Umbrales, aviso, movimientos individuales y acciones de la sesión se conservan solo en memoria; persistencia completa y edición de perfiles/permisos quedan pendientes.
- La sustitución de la fuente por lecturas del nodo real corresponde a la segunda parte; no se afirma que el hardware esté integrado.

Pruebas automatizadas (sin conexión a PostgreSQL real): `node --test web/parking.test.mjs web/admin.test.mjs`.
