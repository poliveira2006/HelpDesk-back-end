const fp = require('fastify-plugin'),
  { Pool } = require('pg'),
  env = require('../config/env');
module.exports = fp(async (app) => {
  const pool = new Pool({
    connectionString: env.databaseUrl,
    ssl: env.dbSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
  await pool.query('select 1');
  app.decorate('db', pool);
  app.addHook('onClose', () => pool.end());
});
