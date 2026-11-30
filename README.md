# Sistema de Estacionamiento Universitario — UPB

Prototipo de un sistema de monitoreo de disponibilidad para el estacionamiento interno de la Universidad Politécnica de Bacalar (UPB). Su objetivo para la comunidad universitaria es responder una pregunta sencilla antes de entrar: **¿hay lugares disponibles o conviene estacionarse afuera?**

El repositorio está dividido en dos aplicaciones independientes:

- **`simulator/`** — backend de simulación de sensores. Cumple con la Actividad 3.3: genera datos aleatorios realistas en intervalos configurables, imprime los datos en consola y los expone por HTTP/SSE.
- **`desktop/`** — aplicación de monitoreo de escritorio con Electron. Tiene ventana frameless, modo claro/oscuro y consume exactamente la misma API que podrá usar el nodo físico ESP32-CAM más adelante.
- **`database/`** — esquema PostgreSQL proporcionado para el proyecto.

## Privacidad y seguridad

La cámara se usa exclusivamente como fuente para **contar vehículos**. El sistema está diseñado para no exponer ni conservar información visual de los autos o de las personas:

- La interfaz pública solo muestra disponibilidad, ocupación y hora de actualización.
- No se muestran fotografías, video ni placas.
- La API física rechaza campos de imagen o placa.
- El backend persiste `ruta_imagen_temp` como `NULL`, aunque la columna exista en el esquema original.
- La meta para el nodo físico es procesar cada captura, producir el conteo y desechar la imagen.

Ver [`docs/privacidad.md`](docs/privacidad.md).

## Arquitectura

```text
ESP32-CAM físico ───────┐
                        ├──> API de telemetría ──> PostgreSQL
Simulador de sensores ──┘             │
                                      └──> App de monitoreo (Electron)
```

Durante el prototipo, la aplicación usa el simulador. Cuando llegue el hardware, el ESP32-CAM podrá enviar el mismo formato de telemetría al endpoint `POST /api/v1/telemetry`, por lo que la interfaz no tendrá que ser rediseñada.

## Variables simuladas

| Variable | Unidad | Rango inicial de simulación | Frecuencia predeterminada |
|---|---|---:|---:|
| Vehículos detectados | vehículos | 0 a capacidad de zona | 1 s |
| Confianza IA promedio | proporción | 0.70–0.99 | 1 s |
| Tiempo de inferencia | ms | 80–320 ms | 1 s |
| Voltaje de batería | V | 3.30–4.20 V | 5 s |
| RSSI Wi‑Fi | dBm | -88 a -35 dBm | 2 s |
| RSSI Bluetooth (diagnóstico) | dBm | -90 a -30 dBm | 2 s |

> Los rangos son configurables y deliberadamente conservadores para el prototipo. Deben ajustarse cuando se mida el comportamiento real del hardware y se defina la batería final.

## Ejecutar el simulador

Requisito: Node.js 20 o superior.

```bash
cd simulator
cp .env.example .env
node src/server.js
```

El servidor queda en `http://127.0.0.1:8787` y empieza a generar datos automáticamente.

Endpoints principales:

- `GET /health`
- `GET /api/v1/sensors`
- `GET /api/v1/telemetry/latest`
- `GET /api/v1/samples/latest`
- `GET /api/v1/stream` — Server-Sent Events
- `POST /api/v1/simulator/start`
- `POST /api/v1/simulator/stop`
- `POST /api/v1/simulator/reset`
- `PATCH /api/v1/config`
- `POST /api/v1/telemetry` — reservado para el nodo físico

## Ejecutar la app de escritorio

```bash
cd desktop
npm install
npm start
```

La app espera el backend en `http://127.0.0.1:8787`.

## Pruebas del simulador

```bash
cd simulator
npm test
```

Las pruebas del núcleo no necesitan base de datos ni hardware.

## PostgreSQL

El esquema original está en `database/01_schema.sql`. Si se define `DATABASE_URL` en `simulator/.env`, el backend intenta guardar cada registro agregado en `registros_monitoreo` usando `NODE_DB_ID` como `id_nodo`.

Ejemplo:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/estacionamiento_upb
NODE_DB_ID=1
```

## Actividad 3.3

La matriz de cumplimiento está documentada en [`docs/actividad-3.3.md`](docs/actividad-3.3.md).

## Tener el repositorio en tu laptop

En la terminal de VS Code, colócate en la carpeta donde guardas tus proyectos y ejecuta:

```bash
git clone https://github.com/vanillebunnie/sistema-estacionamiento-upb.git
cd sistema-estacionamiento-upb
code .
```

La primera vez `git clone` descarga el repositorio completo. Después, para traer cambios nuevos desde GitHub, normalmente basta con:

```bash
git pull
```

Y para subir tus propios cambios:

```bash
git add .
git commit -m "Describe brevemente tu cambio"
git push
```

## Actividad 3.7 — Aplicación web de consulta pública

Desde la raíz del repositorio, con Node.js 20 o superior:

```bash
node web/server.mjs
```

Abre [http://localhost:8788](http://localhost:8788). Esta vista reutiliza el motor del simulador de la Act. 3.3, no requiere base de datos y funciona en computadora y celular. Para acceder desde el celular en la misma red, consulta [las instrucciones](web/README.md). No se exponen datos técnicos ni controles del administrador. Los cajones son una representación ilustrativa de la ocupación simulada, no posiciones reales.
