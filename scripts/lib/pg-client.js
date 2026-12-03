// Cliente pg compartilhado pelos scripts de linha de comando.
// Aplica a mesma regra de TLS da API: em produção exige DB_SSL=true e
// DB_SSL_CA (arquivo da CA do provedor ou "system"). DB_SSL=false só é aceito
// fora de produção.
require('dotenv').config();
const { Client } = require('pg');
const { buildSsl } = require('../../src/config/db-ssl');

module.exports = async ({
  connectionString = process.env.DATABASE_URL,
} = {}) => {
  if (!connectionString) throw new Error('String de conexão ausente');
  const c = new Client({
    connectionString,
    ssl: buildSsl(process.env),
    connectionTimeoutMillis: 10000,
  });
  await c.connect();
  return c;
};
