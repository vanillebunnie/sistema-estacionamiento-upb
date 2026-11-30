import { EventEmitter } from 'node:events';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 0) => Number(value.toFixed(digits));
const randomBetween = (min, max) => min + Math.random() * (max - min);
const randomInt = (min, max) => Math.floor(randomBetween(min, max + 1));

export class ParkingSensorSimulator extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = {
      nodeId: options.nodeId ?? 1,
      nodeCode: options.nodeCode ?? 'ESP32CAM-UPB-01',
      capacity: options.capacity ?? 40,
      intervals: {
        vehicles: options.intervals?.vehicles ?? 1000,
        confidence: options.intervals?.confidence ?? 1000,
        inference: options.intervals?.inference ?? 1000,
        battery: options.intervals?.battery ?? 5000,
        wifi: options.intervals?.wifi ?? 2000,
        bluetooth: options.intervals?.bluetooth ?? 2000
      }
    };

    this.timers = new Map();
    this.running = false;
    this.reset();
  }

  reset() {
    const initialVehicles = randomInt(
      Math.floor(this.options.capacity * 0.25),
      Math.max(1, Math.floor(this.options.capacity * 0.7))
    );

    this.state = {
      vehiculos_detectados: clamp(initialVehicles, 0, this.options.capacity),
      confianza_ia_promedio: round(randomBetween(0.84, 0.96), 3),
      tiempo_inferencia_ms: randomInt(105, 190),
      voltaje_bateria: round(randomBetween(3.95, 4.18), 2),
      rssi_wifi: randomInt(-66, -46),
      rssi_bluetooth: randomInt(-70, -48),
      fecha_captura: new Date().toISOString(),
      source: 'simulator'
    };

    this.latestSamples = {};
    this.emit('reset', this.snapshot());
    return this.snapshot();
  }

  configure(patch = {}) {
    if (Number.isFinite(patch.capacity) && patch.capacity >= 0) {
      this.options.capacity = Math.floor(patch.capacity);
      this.state.vehiculos_detectados = clamp(
        this.state.vehiculos_detectados,
        0,
        this.options.capacity
      );
    }

    if (patch.intervals && typeof patch.intervals === 'object') {
      for (const key of Object.keys(this.options.intervals)) {
        const value = Number(patch.intervals[key]);
        if (Number.isFinite(value) && value >= 100) {
          this.options.intervals[key] = Math.floor(value);
        }
      }
    }

    if (this.running) {
      this.stop();
      this.start();
    }

    return this.getConfig();
  }

  getConfig() {
    return structuredClone(this.options);
  }

  start() {
    if (this.running) return false;
    this.running = true;

    const channels = {
      vehicles: () => this.generateVehicles(),
      confidence: () => this.generateConfidence(),
      inference: () => this.generateInference(),
      battery: () => this.generateBattery(),
      wifi: () => this.generateWifi(),
      bluetooth: () => this.generateBluetooth()
    };

    for (const [channel, producer] of Object.entries(channels)) {
      producer();
      const timer = setInterval(producer, this.options.intervals[channel]);
      timer.unref?.();
      this.timers.set(channel, timer);
    }

    this.emit('status', { running: true });
    return true;
  }

  stop() {
    if (!this.running) return false;
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
    this.running = false;
    this.emit('status', { running: false });
    return true;
  }

  sample(sensorSuffix, variable, value, unit) {
    const sample = {
      sensor_id: `${this.options.nodeCode}:${sensorSuffix}`,
      variable,
      value,
      unit,
      timestamp: new Date().toISOString()
    };

    this.latestSamples[variable] = sample;
    this.state.fecha_captura = sample.timestamp;
    this.emit('sample', sample);
    this.emit('telemetry', this.snapshot());
    return sample;
  }

  generateVehicles() {
    const current = this.state.vehiculos_detectados;
    const movementRoll = Math.random();
    let delta = 0;

    if (movementRoll < 0.11) delta = -1;
    else if (movementRoll > 0.86) delta = 1;

    // En horas normales la ocupación cambia gradualmente; evita saltos irreales.
    this.state.vehiculos_detectados = clamp(
      current + delta,
      0,
      this.options.capacity
    );

    const sample = this.sample(
      'camera',
      'vehiculos_detectados',
      this.state.vehiculos_detectados,
      'vehiculos'
    );

    this.emit('record', this.snapshot());
    return sample;
  }

  generateConfidence() {
    const occupancy = this.state.vehiculos_detectados / Math.max(1,this.options.capacity);
    const crowdPenalty = occupancy > 0.9 ? 0.035 : 0;
    const next = clamp(randomBetween(0.86, 0.99) - crowdPenalty, 0.7, 0.99);
    this.state.confianza_ia_promedio = round(next, 3);
    return this.sample(
      'camera-ai',
      'confianza_ia_promedio',
      this.state.confianza_ia_promedio,
      'proporcion'
    );
  }

  generateInference() {
    const occupancyFactor = Math.round(
      (this.state.vehiculos_detectados / Math.max(1,this.options.capacity)) * 55
    );
    const next = clamp(randomInt(90, 215) + occupancyFactor, 80, 320);
    this.state.tiempo_inferencia_ms = next;
    return this.sample('processor', 'tiempo_inferencia_ms', next, 'ms');
  }

  generateBattery() {
    const drain = randomBetween(0.001, 0.006);
    const noise = randomBetween(-0.003, 0.002);
    const next = clamp(this.state.voltaje_bateria - drain + noise, 3.3, 4.2);
    this.state.voltaje_bateria = round(next, 2);
    return this.sample('power', 'voltaje_bateria', this.state.voltaje_bateria, 'V');
  }

  generateWifi() {
    const step = randomInt(-4, 4);
    this.state.rssi_wifi = clamp(this.state.rssi_wifi + step, -88, -35);
    return this.sample('wifi', 'rssi_wifi', this.state.rssi_wifi, 'dBm');
  }

  generateBluetooth() {
    const step = randomInt(-5, 5);
    this.state.rssi_bluetooth = clamp(this.state.rssi_bluetooth + step, -90, -30);
    return this.sample('bluetooth', 'rssi_bluetooth', this.state.rssi_bluetooth, 'dBm');
  }

  snapshot() {
    return {
      id_nodo: this.options.nodeId,
      codigo_identificador: this.options.nodeCode,
      capacidad_total: this.options.capacity,
      ...structuredClone(this.state),
      cajones_libres: Math.max(
        this.options.capacity - this.state.vehiculos_detectados,
        0
      ),
      porcentaje_ocupacion: round(
        (this.state.vehiculos_detectados / Math.max(1,this.options.capacity)) * 100,
        1
      )
    };
  }

  sensors() {
    return [
      {
        id: `${this.options.nodeCode}:camera`,
        name: 'Cámara OV2640 / detección de vehículos',
        variable: 'vehiculos_detectados',
        unit: 'vehiculos',
        range: [0, this.options.capacity],
        interval_ms: this.options.intervals.vehicles
      },
      {
        id: `${this.options.nodeCode}:camera-ai`,
        name: 'Procesamiento de visión',
        variable: 'confianza_ia_promedio',
        unit: 'proporcion',
        range: [0.7, 0.99],
        interval_ms: this.options.intervals.confidence
      },
      {
        id: `${this.options.nodeCode}:processor`,
        name: 'Procesamiento ESP32-CAM',
        variable: 'tiempo_inferencia_ms',
        unit: 'ms',
        range: [80, 320],
        interval_ms: this.options.intervals.inference
      },
      {
        id: `${this.options.nodeCode}:power`,
        name: 'Alimentación del nodo',
        variable: 'voltaje_bateria',
        unit: 'V',
        range: [3.3, 4.2],
        interval_ms: this.options.intervals.battery
      },
      {
        id: `${this.options.nodeCode}:wifi`,
        name: 'Radio Wi-Fi',
        variable: 'rssi_wifi',
        unit: 'dBm',
        range: [-88, -35],
        interval_ms: this.options.intervals.wifi
      },
      {
        id: `${this.options.nodeCode}:bluetooth`,
        name: 'Módulo Bluetooth',
        variable: 'rssi_bluetooth',
        unit: 'dBm',
        range: [-90, -30],
        interval_ms: this.options.intervals.bluetooth
      }
    ];
  }
}
