# Privacidad por diseño

## Principio

El sistema existe para comunicar **cuántos espacios de estacionamiento están disponibles**, no para identificar vehículos ni personas.

## Datos permitidos

La aplicación de monitoreo puede utilizar y mostrar:

- cantidad de vehículos detectados;
- capacidad total;
- espacios disponibles;
- porcentaje de ocupación;
- confianza promedio del procesamiento;
- tiempo de inferencia;
- voltaje de batería;
- RSSI de Wi‑Fi/Bluetooth;
- fecha y hora de la lectura;
- identificador técnico del nodo.

## Datos que no deben formar parte del producto

- fotografías o video del estacionamiento;
- imágenes recortadas de vehículos;
- placas o texto extraído de placas;
- rostros o datos biométricos;
- información destinada a rastrear un vehículo o una persona.

## Flujo recomendado para la ESP32-CAM

1. Capturar una imagen en memoria.
2. Ejecutar la detección/conteo.
3. Convertir el resultado a un número de vehículos o espacios ocupados.
4. Descartar la captura.
5. Transmitir únicamente telemetría numérica al backend.

La API `POST /api/v1/telemetry` usa una lista blanca de campos y rechaza nombres de campos asociados con imágenes o placas. El repositorio de PostgreSQL guarda siempre `ruta_imagen_temp = NULL`.

> El esquema SQL original conserva la columna `ruta_imagen_temp` porque forma parte del archivo entregado para el proyecto; el prototipo no la utiliza.
