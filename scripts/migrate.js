// Uso: npm run db:migrate
// Usa MIGRATION_DATABASE_URL quando definida (conta operacional); caso
// contrário, usa DATABASE_URL. Nunca use a conta runtime da API em produção.
require('dotenv').config();
const { buildSsl } = require('../src/config/db-ssl');
const { migrate } = require('./lib/migrate');

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

(async () => {
  if (!url) throw new Error('MIGRATION_DATABASE_URL (ou DATABASE_URL) ausente');
  const aplicadas = await migrate({
    connectionString: url,
    ssl: buildSsl(process.env),
    log: (msg, version) =>
      console.log(version ? `${msg} ${version}` : String(msg)),
  });
  console.log(
    aplicadas.length
      ? `${aplicadas.length} migração(ões) aplicada(s).`
      : 'Nenhuma migração pendente.',
  );
})().catch((e) => {
  console.error('Falha nas migrações:', e.message);
  process.exit(1);
});
