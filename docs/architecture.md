# Arquitectura del prototipo

## Objetivo

Permitir desarrollar y probar la aplicación de monitoreo antes de tener disponible el nodo físico ESP32-CAM.

## Decisión principal

El simulador y el hardware real comparten un contrato de telemetría. La aplicación de escritorio no necesita saber si un dato fue generado con `random` o enviado por la ESP32-CAM.

## Flujo de datos

1. El simulador actualiza cada canal de forma independiente.
2. Las muestras se imprimen en consola.
3. El backend mantiene un snapshot agregado.
4. El backend transmite cambios mediante Server-Sent Events (SSE).
5. La app Electron escucha el stream y actualiza el dashboard.
6. Si hay `DATABASE_URL`, los registros de cámara se persisten en PostgreSQL.
7. En la fase física, el ESP32-CAM puede publicar al endpoint `POST /api/v1/telemetry`.
8. La captura usada para el conteo no forma parte del contrato: se descarta y no se envía a la aplicación.
9. La API acepta solo telemetría numérica y rechaza campos de imagen o placa.

## Contrato agregado

```json
{
  "id_nodo": 1,
  "codigo_identificador": "ESP32CAM-UPB-01",
  "vehiculos_detectados": 18,
  "confianza_ia_promedio": 0.934,
  "tiempo_inferencia_ms": 141,
  "voltaje_bateria": 4.07,
  "rssi_wifi": -58,
  "rssi_bluetooth": -63,
  "fecha_captura": "2026-11-18T10:00:00.000Z",
  "source": "simulator"
}
```

`rssi_bluetooth` es diagnóstico adicional y no se inserta en la tabla actual `registros_monitoreo`, porque el esquema proporcionado no incluye esa columna.

## Separación entre vista pública y diagnóstico

El tablero principal prioriza **espacios disponibles**, ocupación y una recomendación simple para la comunidad universitaria. Las vistas de telemetría, alertas y simulación existen para desarrollo/operación y no requieren exponer datos visuales del estacionamiento.
