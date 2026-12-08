const fp = require('fastify-plugin'),
  { Pool } = require('pg'),
  env = require('../config/env');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = fp(async (app) => {
  const pool = new Pool({
    connectionString: env.databaseUrl,
    // TLS validado: usa a CA configurada em DB_SSL_CA (ou o trust store do
    // sistema com DB_SSL_CA=system). Nunca aceite certificado desconhecido.
    ssl: env.dbSsl,
    max: env.dbPoolMax,
    connectionTimeoutMillis: env.dbConnectTimeoutMs,
    idleTimeoutMillis: 30000,
    // Evita que uma query lenta prenda uma conexão indefinidamente.
    statement_timeout: env.dbStatementTimeoutMs,
    query_timeout: env.dbStatementTimeoutMs,
    application_name: 'helpdesk-api',
  });
  // Evita que a queda de conexão de um cliente ocioso (restart do banco, rede)
  // derrube a API inteira com um erro não tratado.
  pool.on('error', (err) => {
    app.log.error({ err }, 'Erro inesperado na pool do PostgreSQL');
  });

  // Falha cedo, mas com algumas tentativas: no Render/Supabase o banco pode
  // ficar indisponível por poucos segundos durante um restart.
  for (let tentativa = 1; ; tentativa++) {
    try {
      await pool.query('select 1');
      break;
    } catch (err) {
      if (tentativa >= env.dbConnectRetries) throw err;
      const espera = Math.min(500 * 2 ** (tentativa - 1), 5000);
      app.log.warn(
        { err, tentativa, espera },
        'Banco indisponível; tentando novamente',
      );
      await sleep(espera);
    }
  }

  app.decorate('db', pool);
  app.addHook('onClose', () => pool.end());
});
