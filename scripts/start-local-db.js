// Sobe um PostgreSQL local embutido (sem admin) e aplica o schema automaticamente.
// Uso: npm run db:local   — depois, em outro terminal: npm run dev
// Encerramento limpo: Ctrl+C no terminal ou npm run db:local:stop
const path = require('path'),
  fs = require('fs');
const EmbeddedPostgres = require('embedded-postgres').default;
const { Client } = require('pg');
const { gracefulExit } = require('exit-hook');
const { migrate } = require('./lib/migrate');

const PORT = 5432,
  DB = 'help360';
const root = path.join(__dirname, '..');
const DIR = path.join(root, '.pgdata');

const probe = async () => {
  const c = new Client({
    host: '127.0.0.1',
    port: PORT,
    user: 'postgres',
    password: 'postgres',
    database: DB,
    connectionTimeoutMillis: 3000,
  });
  try {
    await c.connect();
    await c.end();
    return true;
  } catch {
    return false;
  }
};

const ensureSchema = async () => {
  const c = new Client({
    host: '127.0.0.1',
    port: PORT,
    user: 'postgres',
    password: 'postgres',
    database: DB,
  });
  await c.connect();
  const { rows: t } = await c.query(
    `select to_regclass('public.tickets') as t`,
  );
  if (!t[0].t) {
    await c.query(
      fs.readFileSync(path.join(root, 'database', 'schema.sql'), 'utf8'),
    );
    console.log('Schema aplicado em', DB);
  } else console.log('Schema já aplicado em', DB);
  await c.end();

  const aplicadas = await migrate({
    connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/${DB}`,
    ssl: false,
    log: (msg, version) =>
      console.log(version ? `${msg} ${version}` : String(msg)),
  });
  if (aplicadas.length)
    console.log(`${aplicadas.length} migração(ões) aplicada(s).`);
};

(async () => {
  // Tolerante a um PostgreSQL local já rodando (ex.: processo órfão de uma sessão anterior)
  if (await probe()) {
    console.log(
      `PostgreSQL local já está rodando em 127.0.0.1:${PORT}/${DB}. Nada a iniciar.`,
    );
    await ensureSchema();
    gracefulExit(0); // sai pelo caminho async do exit-hook, sem o aviso de término síncrono
    return;
  }
  const pg = new EmbeddedPostgres({
    databaseDir: DIR,
    port: PORT,
    user: 'postgres',
    password: 'postgres',
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: (m) => {
      process.stdout.write(String(m) + '\n');
      if (/database system is shut down/.test(String(m))) gracefulExit(0); // pg_ctl stop externo também encerra este processo
    },
  });

  if (!fs.existsSync(path.join(DIR, 'PG_VERSION'))) {
    console.log('Inicializando cluster PostgreSQL local...');
    await pg.initialise();
  }
  await pg.start().catch((e) => {
    console.error(
      'Não consegui iniciar o PostgreSQL. Se 5432 estiver ocupada por outro processo, libere a porta ou ajuste a porta em scripts/start-local-db.js.',
    );
    throw e;
  });
  const p = pg.getPgClient('postgres', '127.0.0.1');
  await p.connect();
  const { rows } = await p.query('select 1 from pg_database where datname=$1', [
    DB,
  ]);
  await p.end();
  if (!rows.length) await pg.createDatabase(DB);
  await ensureSchema();

  console.log(
    `\nPostgreSQL local pronto em: postgresql://postgres:postgres@localhost:${PORT}/${DB}`,
  );
  console.log(
    'Mantenha este terminal aberto. Ctrl+C encerra o banco (ou use: npm run db:local:stop).\n',
  );
  const stop = async () => {
    await pg.stop().catch(() => {});
    gracefulExit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
})().catch((e) => {
  console.error('Falha no banco local:', e);
  process.exitCode = 1;
  gracefulExit();
});
