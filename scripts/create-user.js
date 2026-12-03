// uso: npm run create-user -- "Seu Nome" voce@exemplo.com SenhaForte123 <admin|analista|usuario> [Cargo]
const bcrypt = require('bcryptjs');
const connect = require('./lib/pg-client');
const PERFIS = ['admin', 'analista', 'usuario'];
const [nome, email, senha, perfil, cargo = null] = process.argv.slice(2);

if (
  !nome ||
  !email ||
  !senha ||
  senha.length < 8 ||
  !perfil ||
  !PERFIS.includes(perfil)
) {
  console.error(
    'Uso: npm run create-user -- "Nome" email senha(8+) <admin|analista|usuario> [cargo]',
  );
  console.error('O perfil é obrigatório para não criar administrador por omissão.');
  process.exit(1);
}

(async () => {
  const c = await connect({
    connectionString:
      process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  });
  await c.query(
    'insert into usuarios(nome,cargo,email,senha_hash,perfil) values($1,$2,$3,$4,$5)',
    [
      nome,
      cargo,
      email.toLowerCase(),
      await bcrypt.hash(senha, 12),
      perfil,
    ],
  );
  console.log('Usuário criado:', email);
  await c.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
