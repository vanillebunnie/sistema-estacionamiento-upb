# Actividad 3.7 — Vista pública

Desde la raíz del repositorio, con Node.js 20 o superior:

    node web/server.mjs

Abre http://localhost:8788. No necesita npm install, PostgreSQL ni credenciales: el servidor reutiliza directamente ParkingSensorSimulator, desarrollado en la Act. 3.3, en una instancia aislada para esta demostración. No ejecuta el servidor de administración ni escribe en la base de datos de la universidad.

Para probar desde un celular en la misma red de confianza (si la red y el firewall permiten conexiones entre dispositivos):

    WEB_HOST=0.0.0.0 node web/server.mjs

En Mac, consulta la IP de tu interfaz Wi-Fi con ipconfig getifaddr en0 (si no devuelve nada, revisa la IP en Ajustes del Sistema > Red). Abre http://IP_DE_TU_MAC:8788 en el celular. Detén el servidor con Ctrl+C. No expongas el puerto de administración 8787 ni PostgreSQL.

La vista pública utiliza 35 posiciones según el esquema del equipo: 19 del lado izquierdo (6 administrativas junto al edificio), 16 del derecho (una rampa sin uso de estacionamiento), 34 utilizables y 28 de uso general. El motor de la Act. 3.3 simula hasta 34 vehículos; la proyección conserva estados y separa el conteo de los 28 cajones generales. CAMERA_INTERVAL_MS (1000 por defecto) permite cambiar la frecuencia. El esquema se presenta vertical en celular y horizontal en escritorio. El emblema se extrajo de la portada académica proporcionada por el equipo; los azules se inspiran en él, no en un manual oficial. /api/availability solo entrega datos públicos; no incluye imágenes, placas, diagnósticos ni controles. El frontend consulta el estado cada segundo y marca las lecturas que dejan de actualizarse. Los cajones individuales son ilustrativos y coherentes con el conteo; el sensor/modelo real deberá aportar sus estados para poder indicar posiciones reales. El backend podrá sustituir la fuente simulada por el procesamiento físico sin cambiar la vista pública.

Pruebas del esquema y los conteos: `node --test web/parking.test.mjs`.

La URL local funciona únicamente mientras el servidor esté encendido. Para una URL pública se necesita alojamiento de Node.js autorizado y HTTPS; no se debe publicar la base de datos ni hacer público el repositorio privado sin autorización.
