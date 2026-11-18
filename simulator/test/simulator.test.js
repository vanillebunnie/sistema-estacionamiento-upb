import test from 'node:test';
import assert from 'node:assert/strict';
import { ParkingSensorSimulator } from '../src/simulator.js';

const makeSimulator = () =>
  new ParkingSensorSimulator({
    nodeId: 1,
    nodeCode: 'TEST-NODE',
    capacity: 25,
    intervals: {
      vehicles: 100,
      confidence: 100,
      inference: 100,
      battery: 100,
      wifi: 100,
      bluetooth: 100
    }
  });

test('snapshot respeta los rangos principales', () => {
  const sim = makeSimulator();
  for (let i = 0; i < 100; i += 1) {
    sim.generateVehicles();
    sim.generateConfidence();
    sim.generateInference();
    sim.generateBattery();
    sim.generateWifi();
    sim.generateBluetooth();

    const s = sim.snapshot();
    assert.ok(s.vehiculos_detectados >= 0 && s.vehiculos_detectados <= 25);
    assert.ok(s.confianza_ia_promedio >= 0.7 && s.confianza_ia_promedio <= 0.99);
    assert.ok(s.tiempo_inferencia_ms >= 80 && s.tiempo_inferencia_ms <= 320);
    assert.ok(s.voltaje_bateria >= 3.3 && s.voltaje_bateria <= 4.2);
    assert.ok(s.rssi_wifi >= -88 && s.rssi_wifi <= -35);
    assert.ok(s.rssi_bluetooth >= -90 && s.rssi_bluetooth <= -30);
  }
});

test('cada muestra contiene identificador, variable, valor, unidad y timestamp', () => {
  const sim = makeSimulator();
  const sample = sim.generateWifi();

  assert.equal(sample.sensor_id, 'TEST-NODE:wifi');
  assert.equal(sample.variable, 'rssi_wifi');
  assert.equal(typeof sample.value, 'number');
  assert.equal(sample.unit, 'dBm');
  assert.ok(!Number.isNaN(Date.parse(sample.timestamp)));
});

test('configuración permite cambiar capacidad e intervalos', () => {
  const sim = makeSimulator();
  const next = sim.configure({ capacity: 60, intervals: { wifi: 750 } });

  assert.equal(next.capacity, 60);
  assert.equal(next.intervals.wifi, 750);
});
