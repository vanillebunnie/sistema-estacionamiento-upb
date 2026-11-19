import 'dotenv/config';

const numberFromEnv = (name, fallback) => {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: numberFromEnv('PORT', 8787),
  nodeId: numberFromEnv('NODE_ID', 1),
  nodeCode: process.env.NODE_CODE || 'ESP32CAM-UPB-01',
  capacity: numberFromEnv('PARKING_CAPACITY', 40),
  intervals: {
    vehicles: numberFromEnv('CAMERA_INTERVAL_MS', 1000),
    confidence: numberFromEnv('CONFIDENCE_INTERVAL_MS', 1000),
    inference: numberFromEnv('INFERENCE_INTERVAL_MS', 1000),
    battery: numberFromEnv('BATTERY_INTERVAL_MS', 5000),
    wifi: numberFromEnv('WIFI_INTERVAL_MS', 2000),
    bluetooth: numberFromEnv('BLUETOOTH_INTERVAL_MS', 2000)
  },
  databaseUrl: process.env.DATABASE_URL || '',
  nodeDbId: numberFromEnv('NODE_DB_ID', 1)
};
