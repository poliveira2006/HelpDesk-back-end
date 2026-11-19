// Cliente pg compartilhado pelos scripts de linha de comando.
// Aplica a mesma regra de SSL da API: desligado apenas com DB_SSL=false.
require('dotenv').config();
const { Client } = require('pg');

module.exports = async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ausente');
  const c = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
  });
  await c.connect();
  return c;
};
