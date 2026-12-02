// Sobe um PostgreSQL real para os testes de integração:
// - em CI/local com TEST_DATABASE_URL, usa esse banco (deve ser descartável);
// - sem a variável, inicia um cluster embutido em porta livre.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { Client } = require('pg');
const { migrate } = require('../../scripts/lib/migrate');

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });

const resetSchema = async (connectionString) => {
  const c = new Client({ connectionString, ssl: false });
  await c.connect();
  try {
    await c.query('drop schema if exists public cascade; create schema public;');
  } finally {
    await c.end();
  }
};

async function startTestDatabase() {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    await resetSchema(external);
    await migrate({ connectionString: external, ssl: false });
    return {
      connectionString: external,
      external: true,
      stop: async () => {},
    };
  }

  const EmbeddedPostgres = require('embedded-postgres').default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpdesk-it-'));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    autoRehydrateSymlinks: true,
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('helpdesk_test');
  const connectionString = `postgresql://postgres:postgres@127.0.0.1:${port}/helpdesk_test`;
  await migrate({ connectionString, ssl: false });

  return {
    connectionString,
    external: false,
    stop: async () => {
      await pg.stop().catch(() => {});
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

module.exports = { startTestDatabase };
