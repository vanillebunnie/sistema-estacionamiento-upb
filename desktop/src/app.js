const API = 'http://127.0.0.1:8787';
const state = {
  connected: false,
  telemetry: null,
  samples: new Map(),
  eventSource: null,
  simulatorRunning: null
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const formatDate = (iso) => {
  if (!iso) return 'Sin datos';
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'short',
    timeStyle: 'medium'
  }).format(new Date(iso));
};

const qualityFromRssi = (rssi) => {
  if (rssi >= -55) return ['Excelente', 'ok'];
  if (rssi >= -67) return ['Buena', 'ok'];
  if (rssi >= -78) return ['Débil', 'warn'];
  return ['Muy débil', 'error'];
};

const batteryState = (voltage) => {
  if (voltage >= 3.8) return ['Normal', 'ok'];
  if (voltage >= 3.45) return ['Baja', 'warn'];
  return ['Crítica', 'error'];
};

function setConnected(connected) {
  state.connected = connected;
  $('#connectionDot').className = `status-dot ${connected ? 'online' : 'offline'}`;
  $('#connectionText').textContent = connected ? 'Conectado' : 'Sin conexión';
  $('#backendStatus').textContent = connected ? 'Conectado' : 'Sin conexión';
  $('#backendStatus').className = `status-badge ${connected ? 'ok' : 'error'}`;
}

function renderTelemetry(data) {
  state.telemetry = data;
  const occupancy = Number(data.porcentaje_ocupacion || 0);
  $('#occupancyValue').textContent = occupancy.toFixed(1);
  $('#occupancyBar').style.width = `${Math.min(100, occupancy)}%`;
  $('#vehiclesValue').textContent = `${data.vehiculos_detectados ?? '--'} vehículos`;
  $('#capacityValue').textContent = `${data.capacidad_total ?? '--'} cajones`;
  const freeSpaces = Number(data.cajones_libres ?? 0);
  $('#freeSpacesValue').textContent = data.cajones_libres ?? '--';
  const availabilityMessage = $('#availabilityMessage');
  const availabilityDetail = $('#availabilityDetail');
  const availabilityDot = $('#availabilityDot');
  if (data.cajones_libres == null) {
    availabilityMessage.textContent = 'Esperando datos';
    availabilityDetail.textContent = 'La recomendación aparecerá al conectar el sistema.';
    availabilityDot.className = 'availability-dot';
  } else if (freeSpaces <= 0) {
    availabilityMessage.textContent = 'Estacionamiento interno lleno';
    availabilityDetail.textContent = 'Conviene estacionarse afuera o enfrente de la universidad.';
    availabilityDot.className = 'availability-dot full';
  } else if (freeSpaces <= Math.max(2, Math.ceil(Number(data.capacidad_total || 1) * 0.1))) {
    availabilityMessage.textContent = 'Quedan muy pocos lugares';
    availabilityDetail.textContent = 'Puede llenarse antes de que llegues; considera estacionarte afuera.';
    availabilityDot.className = 'availability-dot limited';
  } else {
    availabilityMessage.textContent = 'Sí hay lugares disponibles';
    availabilityDetail.textContent = 'Puedes considerar entrar al estacionamiento interno.';
    availabilityDot.className = 'availability-dot available';
  }
  $('#batteryValue').textContent = Number(data.voltaje_bateria || 0).toFixed(2);
  $('#wifiValue').textContent = data.rssi_wifi ?? '--';
  $('#confidenceValue').textContent = data.confianza_ia_promedio != null ? `${(data.confianza_ia_promedio * 100).toFixed(1)}%` : '--';
  $('#inferenceValue').textContent = `${data.tiempo_inferencia_ms ?? '--'} ms`;
  $('#bluetoothValue').textContent = `${data.rssi_bluetooth ?? '--'} dBm`;
  $('#nodeCode').textContent = data.codigo_identificador || 'ESP32CAM-UPB-01';
  $('#lastUpdate').textContent = `Actualizado ${formatDate(data.fecha_captura)}`;
  $('#dataSourcePill').textContent = (data.source || 'simulator').toUpperCase();

  const [batteryLabel] = batteryState(Number(data.voltaje_bateria || 0));
  const [wifiLabel] = qualityFromRssi(Number(data.rssi_wifi || -99));
  $('#batteryState').textContent = batteryLabel;
  $('#wifiState').textContent = wifiLabel;

  renderHealth(data);
  renderAlerts(data.alerts || []);
}

function renderHealth(data) {
  const [batteryLabel, batteryClass] = batteryState(Number(data.voltaje_bateria || 0));
  const [wifiLabel, wifiClass] = qualityFromRssi(Number(data.rssi_wifi || -99));
  const confidence = Number(data.confianza_ia_promedio || 0);
  const aiClass = confidence >= 0.85 ? 'ok' : confidence >= 0.75 ? 'warn' : 'error';
  const aiLabel = confidence >= 0.85 ? 'Visión estable' : confidence >= 0.75 ? 'Confianza moderada' : 'Confianza baja';

  $('#healthList').innerHTML = `
    <div class="health-item"><span class="health-icon ${batteryClass}">${batteryClass === 'ok' ? '✓' : '!'}</span><div><strong>Batería: ${batteryLabel}</strong><p>${Number(data.voltaje_bateria || 0).toFixed(2)} V reportados por el nodo.</p></div></div>
    <div class="health-item"><span class="health-icon ${wifiClass}">${wifiClass === 'ok' ? '✓' : '!'}</span><div><strong>Wi‑Fi: ${wifiLabel}</strong><p>${data.rssi_wifi ?? '--'} dBm de intensidad de señal.</p></div></div>
    <div class="health-item"><span class="health-icon ${aiClass}">${aiClass === 'ok' ? '✓' : '!'}</span><div><strong>${aiLabel}</strong><p>Confianza promedio ${(confidence * 100).toFixed(1)}%.</p></div></div>
  `;
}

function renderAlerts(alerts) {
  const labels = {
    bateria_baja: ['Batería baja', 'El voltaje del nodo cayó al umbral de advertencia.'],
    desconexion: ['Nodo desconectado', 'No se reciben datos del nodo dentro del tiempo esperado.'],
    error_camara: ['Error de cámara', 'La cámara no está entregando lecturas válidas.'],
    sobrecupo: ['Sobrecupo', 'El conteo supera la capacidad configurada de la zona.'],
    senal_debil: ['Señal Wi‑Fi débil', 'La intensidad de señal puede comprometer la transmisión.']
  };

  if (!alerts.length) {
    $('#alertsContainer').innerHTML = '<article class="panel empty-state"><div class="empty-symbol">✓</div><h2>Sin alertas activas</h2><p>El nodo está operando dentro de los umbrales configurados.</p></article>';
    return;
  }

  $('#alertsContainer').innerHTML = alerts.map((type) => {
    const [title, description] = labels[type] || [type, 'Se detectó una condición de advertencia.'];
    return `<article class="panel alert-card"><span class="health-icon error">!</span><div><h3>${title}</h3><p>${description}</p></div></article>`;
  }).join('');
}

function renderSamples() {
  const samples = [...state.samples.values()].sort((a, b) => a.variable.localeCompare(b.variable));
  if (!samples.length) return;

  $('#telemetryTable').innerHTML = samples.map((sample) => `
    <tr>
      <td>${sample.sensor_id}</td>
      <td>${sample.variable}</td>
      <td><strong>${sample.value}</strong></td>
      <td>${sample.unit}</td>
      <td>${formatDate(sample.timestamp)}</td>
    </tr>
  `).join('');
}

function appendConsole(sample) {
  const box = $('#sampleConsole');
  box.querySelector('.console-empty')?.remove();
  const line = document.createElement('div');
  line.className = 'console-line';
  const time = new Date(sample.timestamp).toLocaleTimeString('es-MX');
  line.innerHTML = `[${time}] ${sample.sensor_id} · <span class="variable">${sample.variable}</span> = ${sample.value} ${sample.unit}`;
  box.prepend(line);
  while (box.children.length > 80) box.lastElementChild.remove();
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function hydrate() {
  try {
    const [health, telemetry, config] = await Promise.all([
      api('/health'),
      api('/api/v1/telemetry/latest'),
      api('/api/v1/config')
    ]);
    setConnected(true);
    state.simulatorRunning = health.running;
    renderSimulatorStatus();
    renderTelemetry(telemetry);
    $('#intervalRange').value = config.intervals.vehicles;
    $('#intervalLabel').textContent = `${config.intervals.vehicles} ms`;
    $('#capacityInput').value = config.capacity;
  } catch {
    setConnected(false);
    renderSimulatorStatus();
  }
}

function connectStream() {
  state.eventSource?.close();
  const stream = new EventSource(`${API}/api/v1/stream`);
  state.eventSource = stream;

  stream.addEventListener('open', () => setConnected(true));
  stream.addEventListener('error', () => setConnected(false));
  stream.addEventListener('telemetry', (event) => renderTelemetry(JSON.parse(event.data)));
  stream.addEventListener('sample', (event) => {
    const sample = JSON.parse(event.data);
    state.samples.set(sample.variable, sample);
    renderSamples();
    appendConsole(sample);
  });
  stream.addEventListener('status', (event) => {
    state.simulatorRunning = JSON.parse(event.data).running;
    renderSimulatorStatus();
  });
  stream.addEventListener('physical-telemetry', (event) => {
    const physical = JSON.parse(event.data);
    renderTelemetry({ ...physical, source: 'physical' });
  });
}

function renderSimulatorStatus() {
  const badge = $('#simStatus');
  if (!state.connected) {
    badge.textContent = 'Sin conexión';
    badge.className = 'status-badge error';
    return;
  }
  badge.textContent = state.simulatorRunning ? 'Generando datos' : 'Detenido';
  badge.className = `status-badge ${state.simulatorRunning ? 'ok' : 'warn'}`;
}

function initNavigation() {
  $$('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      $$('.nav-item').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      $$('.page').forEach((page) => page.classList.remove('active'));
      $(`#page-${button.dataset.page}`).classList.add('active');
    });
  });
}

function initWindowControls() {
  $('#minimizeBtn').addEventListener('click', () => window.desktop?.minimize());
  $('#maximizeBtn').addEventListener('click', () => window.desktop?.maximize());
  $('#closeBtn').addEventListener('click', () => window.desktop?.close());
}

function initTheme() {
  const stored = localStorage.getItem('theme');
  const dark = stored === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  $('#themeToggle').setAttribute('aria-checked', String(dark));

  $('#themeToggle').addEventListener('click', () => {
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    $('#themeToggle').setAttribute('aria-checked', String(nextDark));
    localStorage.setItem('theme', nextDark ? 'dark' : 'light');
  });
}

function initSimulatorControls() {
  $('#intervalRange').addEventListener('input', (event) => {
    $('#intervalLabel').textContent = `${event.target.value} ms`;
  });

  $('#intervalRange').addEventListener('change', async (event) => {
    try {
      await api('/api/v1/config', {
        method: 'PATCH',
        body: JSON.stringify({ intervals: { vehicles: Number(event.target.value) } })
      });
    } catch { setConnected(false); }
  });

  $('#capacityInput').addEventListener('change', async (event) => {
    try {
      await api('/api/v1/config', {
        method: 'PATCH',
        body: JSON.stringify({ capacity: Number(event.target.value) })
      });
    } catch { setConnected(false); }
  });

  $('#startBtn').addEventListener('click', async () => {
    try {
      const data = await api('/api/v1/simulator/start', { method: 'POST' });
      state.simulatorRunning = data.running;
      renderSimulatorStatus();
    } catch { setConnected(false); }
  });

  $('#stopBtn').addEventListener('click', async () => {
    try {
      const data = await api('/api/v1/simulator/stop', { method: 'POST' });
      state.simulatorRunning = data.running;
      renderSimulatorStatus();
    } catch { setConnected(false); }
  });

  $('#resetBtn').addEventListener('click', async () => {
    try {
      renderTelemetry(await api('/api/v1/simulator/reset', { method: 'POST' }));
    } catch { setConnected(false); }
  });

  $('#clearConsoleBtn').addEventListener('click', () => {
    $('#sampleConsole').innerHTML = '<div class="console-empty">Las muestras aparecerán aquí.</div>';
  });
}

initNavigation();
initWindowControls();
initTheme();
initSimulatorControls();
hydrate();
connectStream();
setInterval(hydrate, 10000);
