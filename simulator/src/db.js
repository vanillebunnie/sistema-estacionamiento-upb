export class TelemetryRepository {
  constructor({ databaseUrl = '', nodeDbId = 1 } = {}) {
    this.databaseUrl = databaseUrl;
    this.nodeDbId = nodeDbId;
    this.pool = null;
    this.enabled = Boolean(databaseUrl);
  }

  async connect() {
    if (!this.enabled) {
      console.warn('[db] DATABASE_URL no configurada. La telemetría solo se mostrará en consola.');
      return false;
    }

    try {
      const { Pool } = await import('pg');
      this.pool = new Pool({ connectionString: this.databaseUrl });
      await this.pool.query('SELECT 1');
      console.log('[db] PostgreSQL conectado.');
      return true;
    } catch (error) {
      console.error('[db] No se pudo conectar a PostgreSQL:', error.message);
      this.pool = null;
      this.enabled = false;
      return false;
    }
  }

  async save(record) {
    if (!this.pool) return false;

    const sql = `
      INSERT INTO registros_monitoreo (
        id_nodo,
        vehiculos_detectados,
        confianza_ia_promedio,
        tiempo_inferencia_ms,
        voltaje_bateria,
        rssi_wifi,
        ruta_imagen_temp,
        fecha_captura
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;

    const values = [
      this.nodeDbId,
      record.vehiculos_detectados,
      record.confianza_ia_promedio,
      record.tiempo_inferencia_ms,
      record.voltaje_bateria,
      record.rssi_wifi,
      null, // Privacidad por diseño: nunca persistimos imágenes del estacionamiento.
      record.fecha_captura
    ];

    try {
      await this.pool.query(sql, values);
      return true;
    } catch (error) {
      console.error('[db] Error guardando telemetría:', error.message);
      return false;
    }
  }

  async close() {
    await this.pool?.end();
  }
}
