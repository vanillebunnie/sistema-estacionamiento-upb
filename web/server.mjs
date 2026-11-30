import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { ParkingSensorSimulator } from '../simulator/src/simulator.js';

const host = process.env.WEB_HOST || '127.0.0.1';
const port = Number(process.env.WEB_PORT || 8788);
const capacity = Number(process.env.PARKING_CAPACITY || 40);
const interval = Number(process.env.CAMERA_INTERVAL_MS || 1000);
if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500 || !Number.isFinite(interval) || interval < 100 || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Configuración web inválida.');
const html = await readFile(new URL('./public/index.html', import.meta.url));
const simulator = new ParkingSensorSimulator({capacity, intervals: {vehicles: interval}});
let state = null;

// Solo hay conteo agregado: el esquema asigna cajones ficticios, nunca posiciones reales.
function publish(record) {
  const total = record.capacidad_total;
  const occupied = Math.max(0, Math.min(total, record.vehiculos_detectados));
  const previous = state;
  const slots = previous?.total === total ? previous.slots.slice() : Array(total).fill(false);
  let count = slots.filter(Boolean).length;
  while (count !== occupied) {
    const candidates = slots.map((value, i) => value === (count > occupied) ? i : -1).filter(i => i >= 0);
    slots[candidates[Math.floor(Math.random() * candidates.length)]] = count < occupied;
    count += count < occupied ? 1 : -1;
  }
  const now = record.fecha_captura;
  const delta = previous ? occupied - previous.occupied : 0;
  const change = delta ? {delta, at: now} : previous?.change || null;
  state = {zone: 'Estacionamiento interno', total, occupied, available: total - occupied, slots, updatedAt: now, change, source: 'simulator', slotMode: 'illustrative', staleAfterMs: Math.max(10000, interval * 3)};
}
simulator.on('record', publish);
simulator.start();

const server = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'};
  if (req.method !== 'GET' && req.method !== 'HEAD') {res.writeHead(405, {...headers, Allow: 'GET, HEAD'}); return res.end();}
  if (path === '/' || path === '/index.html') {
    res.writeHead(200, {...headers, 'Content-Type':'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"});
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  if (path === '/api/availability') {
    res.writeHead(state ? 200 : 503, {...headers, 'Content-Type':'application/json; charset=utf-8'});
    return res.end(req.method === 'HEAD' ? undefined : JSON.stringify(state || {error: 'Sin datos'}));
  }
  res.writeHead(404, headers); res.end('No encontrado');
});
server.listen(port, host, () => console.log('Estacionamiento UPB — http://'+host+':'+port+' (simulador de la Act. 3.3)'));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => {simulator.stop(); server.close(() => process.exit(0));});
