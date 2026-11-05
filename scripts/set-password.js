// Troca a senha de um usuário existente.
// uso: npm run set-password -- admin@exemplo.com SenhaForte123
require('dotenv').config();
const { Client } = require('pg'),
  bcrypt = require('bcryptjs');
const [email, senha] = process.argv.slice(2);

if (!email || !senha || senha.length < 8) {
  console.error('Uso: npm run set-password -- email senha(8+)');
  process.exit(1);
}

(async () => {
  const c = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
  });
  await c.connect();
  const { rowCount } = await c.query(
    'update usuarios set senha_hash=$1 where email=$2',
    [await bcrypt.hash(senha, 12), email.toLowerCase()],
  );
  console.log(
    rowCount
      ? `Senha atualizada para ${email}`
      : `Nenhum usuário com o email ${email}`,
  );
  await c.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
