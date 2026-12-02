# Actividades 3.6 y 3.7 — Monitoreo web compartido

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

Se puede probar sin BD. La interfaz indica claramente «Demostración en memoria» y los datos se pierden al terminar el proceso. La cuenta de entorno sirve únicamente para la inicialización y se convierte en una cuenta editable. Las cuentas de demostración y su configuración de seguridad se guardan en web/.private; las lecturas de demostración siguen en memoria. Las cuentas nuevas tienen contraseñas scrypt; las cuentas antiguas con hashes de otro formato requieren una migración de contraseña y no se autentican automáticamente. No se almacenan contraseñas de texto plano en las tablas.

## PostgreSQL de la universidad

Copia la DATABASE_URL real de simulator/.env a web/.env (si contiene caracteres especiales, codifica los del usuario/contraseña en la URL). Revisa NODE_DB_ID con una consulta a nodos_iot. Selecciona solo el nodo de práctica de tu propia base. No ejecutes 01_schema.sql sobre la base existente: contiene DROP. Es necesario aplicar una vez database/03_web_auth.sql en la base de práctica antes de iniciar la administración. También aplica database/04_web_parking_settings.sql antes de iniciar esta versión. Ambas migraciones son no destructivas.

El backend inserta en registros_monitoreo y consulta el historial del nodo configurado. Los controles actualizan estado_operativo e intervalo_sueno_seg del nodo seleccionado; detener o mantener pausa las inserciones, reanudar las continúa. El reinicio simulado dura 2.5 s y conserva los registros anteriores. Los estados de mantenimiento, pausa y reinicio se reflejan en la vista pública, que oculta las cantidades y los estados individuales no confirmados. La configuración de frecuencia se puede cambiar durante la ejecución y se guarda también en el nodo; al reiniciar el proceso se utiliza el intervalo de .env. La base debe estar accesible y el usuario debe tener permisos de SELECT/INSERT/UPDATE correspondientes. No ejecutes dos simuladores que escriban al mismo nodo simultáneamente.

Si te conectas al servidor con SSH, puedes ejecutar el servidor web allí y usar un túnel SSH al puerto 8788 (localhost). No abras PostgreSQL ni el servidor anterior 8787 a Internet. Para acceso público móvil autorizado en una red de confianza, mantén WEB_HOST=127.0.0.1 y configura WEB_PUBLIC_HOST con la IP LAN del servidor y WEB_PUBLIC_PORT=8790 (o un puerto autorizado libre). Abre http://IP_LAN:8790 desde el teléfono. Este puerto sirve solo la consulta pública y sus recursos; ninguna ruta administrativa está habilitada. Ambos puertos comparten las mismas lecturas. No abras puertos en el firewall sin autorización del responsable de la red. La API administrativa solo acepta loopback o un proxy HTTPS local explícitamente configurado; para acceso remoto utiliza un túnel SSH o HTTPS con ADMIN_ORIGIN, TRUST_PROXY=1 y COOKIE_SECURE=1.

## Módulos y alcance

- Login/logout con cookie HttpOnly, sesión de 8 h, limitación de intentos y autorización de API. Administrador gestiona configuración, usuarios y controles; operador consulta y atiende alertas; consulta pública sin login.
- Dashboard y telemetría; estado operativo y 35 posiciones, 28 de uso general. Los estados individuales son ilustrativos y no se derivan de posiciones reales.
- Historial filtrado por fecha del nodo configurado (hasta 500 lecturas) y movimientos por cajón de la sesión.
- Infraestructura del estacionamiento interno, plano físico fijo con configuración individual de tipo y habilitación. El nodo seleccionado se identifica en Resumen; las zonas históricas se conservan en PostgreSQL y no se muestran. No permite crear o eliminar posiciones físicas.
- Alertas por batería y Wi-Fi simuladas, atención de incidencias; no hay sensor físico ni comando de reinicio físico todavía.
- Estadísticas sobre lecturas consultadas y CSV / impresión a PDF.
- Gestión de cuentas (crear, asignar perfil inicial, activar/desactivar), bitácora de acceso de cuentas de BD y acciones en memoria.
- Preferencias claro/oscuro, frecuencia, umbrales y aviso público. Umbrales, aviso, movimientos individuales y acciones de la sesión se conservan solo en memoria; persistencia completa y edición de perfiles/permisos quedan pendientes.
- La sustitución de la fuente por lecturas del nodo real corresponde a la segunda parte; no se afirma que el hardware esté integrado.

Pruebas automatizadas (sin conexión a PostgreSQL real): `node --test web/parking.test.mjs web/admin.test.mjs`.


## Mi cuenta y seguridad

En PostgreSQL, antes de iniciar por primera vez esta versión, ejecuta **solo** la migración no destructiva en tu base de práctica. Desde la raíz del repositorio y con tus parámetros de conexión habituales:

    psql -d NOMBRE_DE_TU_BASE -f database/03_web_auth.sql

Si ya estás dentro de psql en el servidor, usa \i con la ruta absoluta al archivo. El propietario de la base o DBA debe ejecutar la migración. El usuario de la aplicación necesita SELECT y UPDATE sobre web_auth_state. No ejecutes 01_schema.sql: contiene DROP.

En web/.env, configura ADMIN_NAME, ADMIN_EMAIL y ADMIN_PASSWORD para inicializar la primera cuenta. Si ese correo ya existe en la BD, no se sobrescribe: debe coincidir con una cuenta activa de Administrador que tenga contraseña scrypt válida. Si no coincide, configura un correo administrativo nuevo y único para la inicialización autorizada. Las cuentas antiguas con hashes incompatibles requieren una migración autorizada. Una vez inicializada, la cuenta se autentica desde el almacén, no desde .env. Puedes borrar ADMIN_PASSWORD del archivo después de verificar que funciona el inicio de sesión. Cambia el nombre, correo o contraseña en **Mi cuenta**; se revocan todas las sesiones de esa cuenta. Los correos son identificadores de acceso, no se verifica su propiedad por email (no hay servicio SMTP).

En Mi cuenta puedes activar TOTP: escribe la contraseña actual, añade la clave mostrada manualmente a tu aplicación autenticadora (tipo basado en tiempo, seis dígitos, 30 segundos) y confirma. Guarda los ocho códigos de recuperación de un solo uso en un lugar privado. Puedes generar códigos incluso sin MFA. Si olvidas tu contraseña, usa «¿Olvidaste tu contraseña?» con un código de recuperación; si tenías MFA seguirá activa. Si pierdes todos los códigos y el dispositivo, será necesaria recuperación autorizada por el responsable del servidor; no hay recuperación automática por correo ni preguntas de seguridad. No publiques capturas de claves o códigos.

Las contraseñas nuevas se guardan con scrypt (N=32768, r=8, p=3), conservando compatibilidad con hashes scrypt anteriores; las claves TOTP con AES-256-GCM y los códigos de recuperación solo como hashes. La clave de cifrado se genera como archivo privado (web/.private/auth.json.key por defecto); **no debe perderse, compartirse ni subirse a GitHub**. Respáldala de forma segura separada de la base; perderla no desactiva MFA, pero inutiliza el autenticador hasta una recuperación autorizada con códigos. En demo se guarda el estado en web/.private/auth.json. En PostgreSQL se guarda en web_auth_state. Ejecuta una sola instancia administrativa por base; no se admite replicación concurrente del estado de autenticación. No alternes el mismo archivo de demo entre equipos.

La API comprueba identidad y rol en el servidor, emplea cookies HttpOnly, SameSite=Strict, vencimiento por inactividad de 30 minutos y máximo de 8 horas, y limita intentos de acceso. No confía en el rol que declare el navegador. Los scripts de las páginas tienen hashes CSP; las mutaciones requieren cabecera propia y origen permitido. Las operaciones SQL siguen parametrizadas y los archivos estáticos se sirven por una lista cerrada. No se sirven .env, estado de autenticación, ni claves.

Para producción, usa un usuario PostgreSQL exclusivo sin permisos de superusuario, CREATE, DROP o administración de roles; concede solo los permisos necesarios sobre usuarios, perfiles (SELECT), bitacora_accesos (INSERT), registros_monitoreo (SELECT/INSERT), nodos_iot (SELECT y UPDATE de estado/intervalo), zonas_estacionamiento (SELECT), alertas_nodos (SELECT/INSERT/UPDATE de atendida), web_auth_state (SELECT/UPDATE), web_parking_settings (SELECT/INSERT/UPDATE) y las secuencias necesarias. El DBA debe revisar privilegios heredados y limitar el acceso por pg_hba.conf/firewall. No publiques los puertos 5432 ni 8787. Detén el servidor antiguo del simulador que tenía controles sin autenticación; el servidor compartido ya ejecuta el motor del simulador internamente. Para HTTPS, configura un proxy inverso de confianza en loopback que sobrescriba X-Forwarded-Proto, use el dominio configurado en ADMIN_ORIGIN y solo exponga el puerto HTTPS. No actives TRUST_PROXY para un proxy no controlado. Haz una revisión de despliegue y respaldo antes de usar datos reales. La bitácora de acciones permanece en memoria; la auditoría persistente completa requiere trabajo adicional.

Pruebas de seguridad y sincronización: node --test web/parking.test.mjs web/admin.test.mjs.


## Configuración de cajones

En Administración → Infraestructura, selecciona un cajón en el plano o en el selector, elige Uso general / Administrativo y Habilitado / Deshabilitado, y guarda. La rampa R01 queda protegida. Solo el perfil Administrador puede modificar esta configuración, validada en el backend. Los cambios aparecen en ambas vistas y se anotan en la bitácora de la sesión.

Los 35 espacios físicos permanecen en el mapa. Los cajones habilitados de uso general constituyen la capacidad pública; los administrativos habilitados, los deshabilitados y la rampa se cuentan por separado. El simulador limita su capacidad a los cajones habilitados (incluso cero); al cerrar un espacio ocupado puede redistribuir el conteo simulado. Esto no implica que se haya retirado un vehículo real. Los movimientos de configuración no se presentan como movimientos físicos. En la fase física se deberá modelar la ocupación de un espacio cerrado independientemente de su habilitación.

En demostración se guarda la configuración en web/.private/auth.json.parking.json (o junto a AUTH_STATE_PATH); los registros siguen en memoria. En PostgreSQL se guarda por NODE_DB_ID en web_parking_settings. Ejecuta una sola vez como propietario de tu base de práctica, además de la migración de autenticación anterior:

    psql -d NOMBRE_DE_TU_BASE -f database/04_web_parking_settings.sql

No necesitas SQL para la demostración. No se modifica la capacidad física en zonas_estacionamiento ni se borran lecturas históricas; las vistas web calculan la capacidad habilitada a partir de la configuración. La vista SQL heredada de ocupación aún usa el esquema original y deberá adaptarse antes del despliegue oficial.
