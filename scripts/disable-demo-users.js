// Desativa contas de demonstração conhecidas. Use em ambientes publicados que
// tenham recebido o seed:demo por engano.
// Uso: npm run disable-demo-users
const connect = require('./lib/pg-client');

const EMAILS = [
  'ana@exemplo.com',
  'bruno@exemplo.com',
  'carla@exemplo.com',
  'diego@exemplo.com',
];

(async () => {
  const c = await connect({
    connectionString:
      process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  });
  const { rowCount } = await c.query(
    'update usuarios set ativo=false where email = any($1) and ativo',
    [EMAILS],
  );
  console.log(`${rowCount} conta(s) de demonstração desativada(s).`);
  await c.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
