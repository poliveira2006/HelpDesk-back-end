// Runner mínimo de migrações SQL numeradas. Não depende de framework e usa a
// mesma regra de TLS da API.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_SCHEMA = path.join(ROOT, 'database', 'schema.sql');
const DEFAULT_MIGRATIONS = path.join(ROOT, 'database', 'migrations');
const LOCK_KEY = 'helpdesk_schema_migrations';
const BASELINE = '000_baseline';

const listMigrations = (dir) =>
  fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort();

async function migrate({
  connectionString,
  ssl,
  schemaFile = DEFAULT_SCHEMA,
  migrationsDir = DEFAULT_MIGRATIONS,
  log = () => {},
} = {}) {
  if (!connectionString) throw new Error('String de conexão ausente');

  const client = new Client({ connectionString, ssl });
  await client.connect();
  let lockHeld = false;

  try {
    await client.query('select pg_advisory_lock(hashtext($1))', [LOCK_KEY]);
    lockHeld = true;

    await client.query(`
      create table if not exists schema_migrations (
        version    text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    // O Supabase expõe o schema public via PostgREST; sem RLS o histórico de
    // migrações ficaria legível para a chave anon.
    await client.query(
      'alter table schema_migrations enable row level security',
    );

    const hasApp = (
      await client.query(
        "select to_regclass('public.usuarios') is not null as existe",
      )
    ).rows[0].existe;
    const hasBaseline = (
      await client.query('select 1 from schema_migrations where version=$1', [
        BASELINE,
      ])
    ).rowCount;

    if (!hasApp) {
      log('Aplicando baseline database/schema.sql');
      await client.query('begin');
      try {
        await client.query(fs.readFileSync(schemaFile, 'utf8'));
        await client.query(
          'insert into schema_migrations(version) values($1) on conflict do nothing',
          [BASELINE],
        );
        await client.query('commit');
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err;
      }
    } else if (!hasBaseline) {
      log('Banco existente: registrando baseline');
      await client.query(
        'insert into schema_migrations(version) values($1) on conflict do nothing',
        [BASELINE],
      );
    }

    const applied = new Set(
      (await client.query('select version from schema_migrations')).rows.map(
        (r) => r.version,
      ),
    );
    const pendentes = listMigrations(migrationsDir).filter(
      (file) => !applied.has(file.replace(/\.sql$/, '')),
    );

    for (const file of pendentes) {
      const version = file.replace(/\.sql$/, '');
      log('Aplicando', version);
      await client.query('begin');
      try {
        await client.query(
          fs.readFileSync(path.join(migrationsDir, file), 'utf8'),
        );
        await client.query(
          'insert into schema_migrations(version) values($1)',
          [version],
        );
        await client.query('commit');
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw new Error(`Falha na migração ${version}: ${err.message}`, {
          cause: err,
        });
      }
    }

    return pendentes.map((f) => f.replace(/\.sql$/, ''));
  } finally {
    if (lockHeld)
      await client
        .query('select pg_advisory_unlock(hashtext($1))', [LOCK_KEY])
        .catch(() => {});
    await client.end().catch(() => {});
  }
}

module.exports = { migrate, listMigrations };
