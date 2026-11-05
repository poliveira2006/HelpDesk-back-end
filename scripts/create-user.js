// uso: npm run create-user -- "Seu Nome" voce@exemplo.com SenhaForte123 [admin|analista|usuario] [Cargo]
require('dotenv').config();
const { Client } = require('pg'),
  bcrypt = require('bcryptjs');
const [nome, email, senha, perfil = 'admin', cargo = null] =
  process.argv.slice(2);

if (!nome || !email || !senha || senha.length < 8) {
  console.error(
    'Uso: npm run create-user -- "Nome" email senha(8+) [perfil] [cargo]',
  );
  process.exit(1);
}
(async () => {
  const c = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
  });
  await c.connect();
  await c.query(
    'insert into usuarios(nome,cargo,email,senha_hash,perfil) values($1,$2,$3,$4,$5)',
    [nome, cargo, email.toLowerCase(), await bcrypt.hash(senha, 12), perfil],
  );
  console.log('Usuário criado:', email);
  await c.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
