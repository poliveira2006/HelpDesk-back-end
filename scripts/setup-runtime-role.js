// Configura a conta runtime de menor privilégio usada pela API.
// Uso:
//   MIGRATION_DATABASE_URL="postgresql://operador:...@host/db" \
//   DB_APP_USER=helpdesk_app DB_APP_PASSWORD='...' \
//   DB_SSL=true DB_SSL_CA=/caminho/ca.pem npm run db:setup-runtime-role
//
// A senha da conta runtime não deve ser gravada no repositório. A API recebe
// apenas DATABASE_URL com esse usuário; as migrações usam a conta operacional.
require('dotenv').config();
const { Client } = require('pg');
const { buildSsl } = require('../src/config/db-ssl');
const { setupRuntimeRole } = require('./lib/db-roles');

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
const user = process.env.DB_APP_USER;
const password = process.env.DB_APP_PASSWORD;

(async () => {
  if (!url) throw new Error('MIGRATION_DATABASE_URL (ou DATABASE_URL) ausente');
  if (!user || !password) throw new Error('DB_APP_USER e DB_APP_PASSWORD são obrigatórios');

  const client = new Client({ connectionString: url, ssl: buildSsl(process.env) });
  await client.connect();
  try {
    const r = await setupRuntimeRole(client, { user, password });
    console.log(`Conta runtime configurada: ${r.user} (banco ${r.database})`);
    console.log('Use essa conta em DATABASE_URL da API. Não a use para migrações.');
  } finally {
    await client.end();
  }
})().catch((e) => {
  console.error('Falha ao configurar conta runtime:', e.message);
  process.exit(1);
});
