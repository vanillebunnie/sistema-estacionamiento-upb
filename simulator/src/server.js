import http from 'node:http';
import { URL } from 'node:url';
import { config } from './config.js';
import { ParkingSensorSimulator } from './simulator.js';
import { TelemetryRepository } from './db.js';

const simulator = new ParkingSensorSimulator(config);
const repository = new TelemetryRepository({
  databaseUrl: config.databaseUrl,
  nodeDbId: config.nodeDbId
});

const clients = new Set();
let lastPhysicalTelemetry = null;

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8'
};

const sendJson = (res, status, data) => {
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
};

const readJson = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error('Payload demasiado grande');
  }
  return body ? JSON.parse(body) : {};
};

const broadcast = (event, data) => {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) client.write(payload);
};

const alertState = (record) => {
  const alerts = [];
  if (record.voltaje_bateria <= 3.45) alerts.push('bateria_baja');
  if (record.rssi_wifi <= -78) alerts.push('senal_debil');
  if (record.vehiculos_detectados > record.capacidad_total) alerts.push('sobrecupo');
  return alerts;
};

simulator.on('sample', (sample) => {
  console.log(
    `[${sample.timestamp}] ${sample.sensor_id} | ${sample.variable} = ${sample.value} ${sample.unit}`
  );
  broadcast('sample', sample);
});

simulator.on('telemetry', (record) => {
  broadcast('telemetry', { ...record, alerts: alertState(record) });
});

simulator.on('record', async (record) => {
  await repository.save(record);
});

simulator.on('status', (status) => broadcast('status', status));

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'upb-parking-sensor-simulator',
        running: simulator.running,
        timestamp: new Date().toISOString()
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/sensors') {
      return sendJson(res, 200, simulator.sensors());
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/telemetry/latest') {
      return sendJson(res, 200, {
        ...simulator.snapshot(),
        alerts: alertState(simulator.snapshot()),
        last_physical_telemetry: lastPhysicalTelemetry
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/samples/latest') {
      return sendJson(res, 200, simulator.latestSamples);
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/config') {
      return sendJson(res, 200, simulator.getConfig());
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/stream') {
      res.writeHead(200, {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Content-Type': 'text/event-stream'
      });
      res.write(`event: telemetry\ndata: ${JSON.stringify(simulator.snapshot())}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/simulator/start') {
      simulator.start();
      return sendJson(res, 200, { running: simulator.running });
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/simulator/stop') {
      simulator.stop();
      return sendJson(res, 200, { running: simulator.running });
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/simulator/reset') {
      return sendJson(res, 200, simulator.reset());
    }

    if (req.method === 'PATCH' && url.pathname === '/api/v1/config') {
      const patch = await readJson(req);
      return sendJson(res, 200, simulator.configure(patch));
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/telemetry') {
      const data = await readJson(req);
      const required = [
        'vehiculos_detectados',
        'confianza_ia_promedio',
        'tiempo_inferencia_ms',
        'voltaje_bateria',
        'rssi_wifi'
      ];

      const forbidden = [
        'imagen',
        'image',
        'image_base64',
        'ruta_imagen_temp',
        'placa',
        'placas',
        'plate',
        'license_plate'
      ];
      const sensitiveFields = forbidden.filter((field) => field in data);
      if (sensitiveFields.length) {
        return sendJson(res, 400, {
          error: 'La API de telemetría no acepta imágenes, placas ni datos identificables de vehículos.',
          forbidden_fields: sensitiveFields
        });
      }

      const missing = required.filter((field) => !(field in data));
      if (missing.length) {
        return sendJson(res, 400, { error: 'Faltan campos obligatorios', missing });
      }

      // Lista blanca: solo conservamos telemetría necesaria para disponibilidad y salud del nodo.
      lastPhysicalTelemetry = {
        id_nodo: data.id_nodo ?? config.nodeId,
        codigo_identificador: data.codigo_identificador ?? config.nodeCode,
        capacidad_total: data.capacidad_total ?? config.capacity,
        vehiculos_detectados: Number(data.vehiculos_detectados),
        confianza_ia_promedio: Number(data.confianza_ia_promedio),
        tiempo_inferencia_ms: Number(data.tiempo_inferencia_ms),
        voltaje_bateria: Number(data.voltaje_bateria),
        rssi_wifi: Number(data.rssi_wifi),
        rssi_bluetooth: data.rssi_bluetooth == null ? undefined : Number(data.rssi_bluetooth),
        source: 'physical',
        fecha_captura: data.fecha_captura || new Date().toISOString()
      };
      lastPhysicalTelemetry.cajones_libres = Math.max(
        lastPhysicalTelemetry.capacidad_total - lastPhysicalTelemetry.vehiculos_detectados,
        0
      );
      lastPhysicalTelemetry.porcentaje_ocupacion = Number((
        (lastPhysicalTelemetry.vehiculos_detectados / lastPhysicalTelemetry.capacidad_total) * 100
      ).toFixed(1));

      broadcast('physical-telemetry', lastPhysicalTelemetry);
      await repository.save(lastPhysicalTelemetry);
      return sendJson(res, 202, { accepted: true, telemetry: lastPhysicalTelemetry });
    }

    return sendJson(res, 404, { error: 'Ruta no encontrada' });
  } catch (error) {
    return sendJson(res, 500, { error: error.message });
  }
});

await repository.connect();
simulator.start();

server.listen(config.port, config.host, () => {
  console.log(`\nUPB Parking Sensor Simulator`);
  console.log(`API: http://${config.host}:${config.port}`);
  console.log(`Capacidad simulada: ${config.capacity} cajones`);
  console.log('Presiona Ctrl+C para detener.\n');
});

const shutdown = async () => {
  simulator.stop();
  await repository.close();
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
