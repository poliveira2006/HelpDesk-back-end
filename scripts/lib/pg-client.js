// Cliente pg compartilhado pelos scripts de linha de comando.
// Aplica a mesma regra de TLS da API: em produção exige DB_SSL=true e
// DB_SSL_CA (arquivo da CA do provedor ou "system"). DB_SSL=false só é aceito
// fora de produção.
require('dotenv').config();
const { Client } = require('pg');
const { buildSsl } = require('../../src/config/db-ssl');

module.exports = async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ausente');
  const c = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: buildSsl(process.env),
    connectionTimeoutMillis: 10000,
  });
  await c.connect();
  return c;
};
