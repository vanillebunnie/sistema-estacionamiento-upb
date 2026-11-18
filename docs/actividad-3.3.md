# Cumplimiento — Actividad 3.3: Desarrollo de Aplicación de Simulador de Sensores

## 1. Identificación de sensores y variables

El elemento de sensado principal es la **cámara OV2640 integrada en la ESP32-CAM**. El Wi‑Fi, Bluetooth, antenas y adaptador USB-TTL son elementos de comunicación/programación, no sensores de ocupación. Para que el prototipo represente también la salud del nodo, se simulan variables de telemetría del hardware.

| Canal simulado | Variable | Unidad | Rango de prototipo |
|---|---|---|---|
| Cámara + procesamiento | `vehiculos_detectados` | vehículos | 0 a capacidad configurada |
| Cámara + IA | `confianza_ia_promedio` | proporción | 0.70 a 0.99 |
| Procesamiento | `tiempo_inferencia_ms` | ms | 80 a 320 |
| Alimentación | `voltaje_bateria` | V | 3.30 a 4.20 |
| Wi‑Fi | `rssi_wifi` | dBm | -88 a -35 |
| Bluetooth (diagnóstico) | `rssi_bluetooth` | dBm | -90 a -30 |

## 2. Valores aleatorios dentro de rangos

`src/simulator.js` usa generación pseudoaleatoria y *random walk* para evitar saltos irreales. El conteo de vehículos cambia gradualmente, el RSSI fluctúa alrededor de su valor previo y la batería presenta una tendencia descendente lenta.

## 3. Intervalos configurables

Cada canal tiene un intervalo independiente en `src/config.js` y puede modificarse mediante variables de entorno o el endpoint `PATCH /api/v1/config`.

Valores iniciales:

- cámara/conteo: 1000 ms
- confianza IA: 1000 ms
- inferencia: 1000 ms
- batería: 5000 ms
- Wi‑Fi: 2000 ms
- Bluetooth: 2000 ms

## 4. Backend sin interfaz gráfica

El simulador funciona por sí solo con:

```bash
node src/server.js
```

La carpeta `desktop/` es una aplicación de monitoreo separada y no es necesaria para demostrar el funcionamiento del simulador.

## 5. Simulación independiente

Cada canal usa su propio temporizador. Por ello batería, señal y cámara pueden generar valores a frecuencias diferentes.

## 6. Estructura mínima de cada dato

Cada muestra individual se entrega así:

```json
{
  "sensor_id": "ESP32CAM-UPB-01:wifi",
  "variable": "rssi_wifi",
  "value": -61,
  "unit": "dBm",
  "timestamp": "2026-11-18T10:00:00.000Z"
}
```

Además, el backend mantiene un registro agregado compatible con la tabla `registros_monitoreo` del proyecto.

## 7. Impresión en consola

Cada muestra se imprime automáticamente en terminal con fecha, identificador, variable, valor y unidad.
