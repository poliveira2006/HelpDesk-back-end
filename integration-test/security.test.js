const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const tls = require('node:tls');
const { Client, Pool } = require('pg');
const selfsigned = require('selfsigned');
const { startTestDatabase } = require('./helpers/db');
const {
  setupRuntimeRole,
  dropRuntimeRole,
} = require('../scripts/lib/db-roles');

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const token = () => crypto.randomBytes(32).toString('hex');

let db;
let app;
let admin;
let baseUrl;
let buildApp;

const bearer = (t) => ({ authorization: `Bearer ${t}` });

async function createUser({
  email,
  senha = 'SenhaForte123',
  nome = 'Usuário Teste',
  perfil = 'admin',
  ativo = true,
} = {}) {
  const hash = await bcrypt.hash(senha, 4);
  const { rows } = await admin.query(
    `insert into usuarios(nome,email,senha_hash,perfil,ativo)
     values($1,$2,$3,$4,$5) returning id`,
    [nome, email, hash, perfil, ativo],
  );
  return rows[0].id;
}

async function login(email, senha = 'SenhaForte123') {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, senha },
  });
}

async function loginToken(email, senha) {
  const r = await login(email, senha);
  assert.equal(r.statusCode, 200, r.body);
  return r.json().token;
}

async function me(t) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/auth/me',
    headers: bearer(t),
  });
}

test.before(async () => {
  db = await startTestDatabase();
  baseUrl = db.connectionString;

  // Variáveis precisam existir antes de carregar src/config/env.js.
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = baseUrl;
  process.env.DB_SSL = 'false';
  process.env.JWT_SECRET = 'x'.repeat(48);
  process.env.CORS_ORIGIN = 'http://localhost:5173';
  process.env.TRUST_PROXY = 'false';
  process.env.EXPORT_RATE_LIMIT_IP_MAX = '100';
  process.env.EXPORT_RATE_LIMIT_USER_MAX = '2';
  delete process.env.RATE_LIMIT_REDIS_URL;

  admin = new Client({ connectionString: baseUrl, ssl: false });
  await admin.connect();
  buildApp = require('../src/app');
  app = await buildApp();
  await app.ready();
});

test.after(async () => {
  if (app) await app.close();
  if (admin) await admin.end();
  if (db) await db.stop();
});

test('TLS rejeita certificado de servidor não confiável', async () => {
  const serverCert = selfsigned.generate(
    [{ name: 'commonName', value: 'localhost' }],
    { days: 1, keySize: 2048, algorithm: 'sha256' },
  );
  const outraCa = selfsigned.generate(
    [{ name: 'commonName', value: 'outra-ca' }],
    { days: 1, keySize: 2048, algorithm: 'sha256' },
  );

  const server = tls.createServer(
    { key: serverCert.private, cert: serverCert.cert },
    (socket) => socket.end(),
  );
  server.on('tlsClientError', () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const socket = tls.connect({
    host: '127.0.0.1',
    port,
    servername: 'localhost',
    ca: outraCa.cert,
    rejectUnauthorized: true,
  });
  socket.setTimeout(5000, () => socket.destroy(new Error('TLS timeout')));

  try {
    await assert.rejects(
      new Promise((resolve, reject) => {
        socket.once('secureConnect', resolve);
        socket.once('error', reject);
      }),
      /certificate|verify|self-signed/i,
    );
  } finally {
    socket.destroy();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('JWT antigo recebe 401 após troca de perfil, desativação e senha', async () => {
  const email = 'revogacao@exemplo.com';
  const id = await createUser({ email, perfil: 'admin' });

  const t1 = await loginToken(email);
  assert.equal((await me(t1)).statusCode, 200);

  // Mudança de perfil: o trigger incrementa token_version.
  await admin.query("update usuarios set perfil='usuario' where id=$1", [id]);
  assert.equal((await me(t1)).statusCode, 401);

  const t2 = await loginToken(email);
  const me2 = await me(t2);
  assert.equal(me2.statusCode, 200);
  assert.equal(me2.json().user.perfil, 'usuario');

  // Desativação: tokens antigos e novos logins são bloqueados.
  await admin.query('update usuarios set ativo=false where id=$1', [id]);
  assert.equal((await me(t2)).statusCode, 401);
  assert.equal((await login(email)).statusCode, 401);

  // Reativa e troca a senha: a sessão antiga cai e a senha antiga não entra.
  await admin.query('update usuarios set ativo=true where id=$1', [id]);
  const t3 = await loginToken(email);
  const troca = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/trocar-senha',
    headers: bearer(t3),
    payload: { senhaAtual: 'SenhaForte123', novaSenha: 'NovaSenha456' },
  });
  assert.equal(troca.statusCode, 200, troca.body);
  assert.equal((await me(t3)).statusCode, 401);
  assert.equal((await login(email)).statusCode, 401);
  await loginToken(email, 'NovaSenha456');
});

test('logout revoga o token atual imediatamente', async () => {
  const email = 'logout@exemplo.com';
  await createUser({ email, perfil: 'usuario' });
  const t = await loginToken(email);

  const logout = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/logout',
    headers: bearer(t),
  });
  assert.equal(logout.statusCode, 200, logout.body);
  assert.equal((await me(t)).statusCode, 401);

  // O usuário continua podendo autenticar novamente.
  await loginToken(email);
});

test('forgot limita por e-mail normalizado mesmo vindo de IPs diferentes', async () => {
  // Endereço inexistente: o limite precisa valer igualmente para não revelar
  // quem tem conta e para o teste não disparar e-mail de verdade.
  const email = 'recuperacao-limite@exemplo.com';

  const pedir = (valor, remoteAddress) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot',
      payload: { email: valor },
      remoteAddress,
    });

  // A primeira chamada usa outra caixa; o limite normaliza antes de contar.
  // IPs diferentes não escapam do limite porque a chave é o e-mail.
  for (let i = 1; i <= 3; i++) {
    const r = await pedir(
      i === 1 ? 'RECUPERACAO-LIMITE@EXEMPLO.COM' : email,
      `10.0.0.${i}`,
    );
    assert.equal(r.statusCode, 200, r.body);
  }

  const bloqueado = await pedir(email, '10.0.0.99');
  assert.equal(bloqueado.statusCode, 429, bloqueado.body);
  assert.ok(bloqueado.headers['retry-after']);
  assert.match(bloqueado.json().erro, /Muitas solicitações/);

  // Um endereço diferente continua liberado.
  const outro = await pedir('outra-conta@exemplo.com', '10.0.0.100');
  assert.equal(outro.statusCode, 200, outro.body);
});

test('criação e assunção usam as chaves de status configuradas', async () => {
  const email = 'status@exemplo.com';
  await createUser({ email, perfil: 'analista' });
  const t = await loginToken(email);
  const ids = (
    await admin.query(`
      select (select id from prioridades order by id limit 1) as prioridade,
             (select id from empresas order by id limit 1) as empresa,
             (select id from areas order by id limit 1) as area,
             (select id from sistemas order by id limit 1) as sistema,
             (select id from categorias order by id limit 1) as categoria
    `)
  ).rows[0];

  const criado = await app.inject({
    method: 'POST',
    url: '/api/v1/tickets',
    headers: bearer(t),
    payload: {
      titulo: 'Ticket com status estável',
      descricao: 'Valida a chave dos status padrão',
      prioridadeId: ids.prioridade,
      empresaId: ids.empresa,
      areaId: ids.area,
      sistemaId: ids.sistema,
      categoriaId: ids.categoria,
    },
  });
  assert.equal(criado.statusCode, 201, criado.body);
  const id = criado.json().id;

  const abertura = await admin.query(
    'select s.chave from tickets t join status s on s.id=t.status_id where t.id=$1',
    [id],
  );
  assert.equal(abertura.rows[0].chave, 'aberto');

  const trabalho = await app.inject({
    method: 'POST',
    url: `/api/v1/tickets/${id}/trabalhar`,
    headers: bearer(t),
  });
  assert.equal(trabalho.statusCode, 200, trabalho.body);

  const andamento = await admin.query(
    'select s.chave from tickets t join status s on s.id=t.status_id where t.id=$1',
    [id],
  );
  assert.equal(andamento.rows[0].chave, 'em_andamento');
});

test('reset de senha é atômico, rejeita reuso e chamadas concorrentes', async () => {
  const email = 'reset@exemplo.com';
  const id = await createUser({ email });
  const raw = token();
  await admin.query(
    "insert into password_resets(usuario_id,token_hash,expira) values($1,$2,now()+interval '30 minutes')",
    [id, sha(raw)],
  );

  const body = { token: raw, senha: 'OutraSenha789' };
  const [a, b] = await Promise.all([
    app.inject({ method: 'POST', url: '/api/v1/auth/reset', payload: body }),
    app.inject({ method: 'POST', url: '/api/v1/auth/reset', payload: body }),
  ]);
  assert.deepEqual(
    [a.statusCode, b.statusCode].sort(),
    [200, 400],
    `${a.body} | ${b.body}`,
  );

  const { rows } = await admin.query(
    'select senha_hash as "senhaHash" from usuarios where id=$1',
    [id],
  );
  assert.equal(await bcrypt.compare('OutraSenha789', rows[0].senhaHash), true);

  // Reuso do mesmo token também falha.
  const reuso = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/reset',
    payload: { token: raw, senha: 'MaisUmaSenha000' },
  });
  assert.equal(reuso.statusCode, 400);

  // Token expirado não altera a senha.
  const expirado = token();
  await admin.query(
    "insert into password_resets(usuario_id,token_hash,expira) values($1,$2,now()-interval '1 minute')",
    [id, sha(expirado)],
  );
  const exp = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/reset',
    payload: { token: expirado, senha: 'SenhaExpirada1' },
  });
  assert.equal(exp.statusCode, 400);

  // Emitir um novo link invalida os anteriores do mesmo usuário.
  const repo = require('../src/modules/auth/repository')(app.db);
  const antigo = token();
  const novo = token();
  await repo.createReset(id, sha(antigo));
  await repo.createReset(id, sha(novo));
  const usaAntigo = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/reset',
    payload: { token: antigo, senha: 'NaoDeveEntrar1' },
  });
  assert.equal(usaAntigo.statusCode, 400);
  const usaNovo = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/reset',
    payload: { token: novo, senha: 'EntraComEssa1' },
  });
  assert.equal(usaNovo.statusCode, 200, usaNovo.body);
});

test('exportação autenticada respeita o limite por usuário', async () => {
  const email = 'limite@exemplo.com';
  await createUser({ email, perfil: 'admin' });
  const t = await loginToken(email);

  const respostas = [];
  for (let i = 0; i < 3; i++) {
    respostas.push(
      await app.inject({
        method: 'GET',
        url: '/api/v1/tickets/export',
        headers: bearer(t),
      }),
    );
  }
  assert.deepEqual(
    respostas.map((r) => r.statusCode),
    [200, 200, 429],
    respostas.map((r) => r.body).join(' | '),
  );
  assert.ok(respostas[2].headers['retry-after']);
});

test('conta runtime só acessa as tabelas e operações necessárias', async () => {
  const user = 'helpdesk_app_test';
  const password = 'SenhaRuntimeForte123';
  await setupRuntimeRole(admin, { user, password });
  const migrationPolicy = await admin.query(
    `select 1
       from pg_policies
      where schemaname='public'
        and tablename='schema_migrations'
        and policyname=$1`,
    [`helpdesk_runtime_${user}`],
  );
  assert.equal(migrationPolicy.rowCount, 0);

  const runtimeUrl = new URL(baseUrl);
  runtimeUrl.username = user;
  runtimeUrl.password = encodeURIComponent(password);
  const runtime = new Pool({ connectionString: runtimeUrl.toString(), ssl: false });

  try {
    const authRepo = require('../src/modules/auth/repository')(runtime);
    const email = 'runtime@exemplo.com';
    const uid = await createUser({ email, perfil: 'analista' });
    const encontrado = await authRepo.findByEmail(email);
    assert.equal(encontrado.id, uid);

    const ticketRepo = require('../src/modules/tickets/repository')(runtime);
    const ids = (
      await admin.query(`
        select (select id from prioridades order by id limit 1) as prioridade,
               (select id from empresas order by id limit 1) as empresa,
               (select id from areas order by id limit 1) as area,
               (select id from sistemas order by id limit 1) as sistema,
               (select id from categorias order by id limit 1) as categoria
      `)
    ).rows[0];

    const ticketId = await ticketRepo.create(
      {
        titulo: 'Ticket criado pela conta runtime',
        descricao: 'Teste de privilégios mínimos',
        prioridadeId: ids.prioridade,
        empresaId: ids.empresa,
        areaId: ids.area,
        sistemaId: ids.sistema,
        categoriaId: ids.categoria,
        comentario: 'Mensagem criada pela conta runtime',
      },
      uid,
    );
    assert.ok(ticketId);
    const lista = await ticketRepo.list(
      { scope: 'todos', page: 1, pageSize: 10 },
      null,
    );
    assert.ok(lista.total >= 1);
    assert.equal(
      await ticketRepo.update(ticketId, { titulo: 'Atualizado' }, null, null, uid),
      1,
    );
    assert.equal(await ticketRepo.remove(ticketId), 1);

    const authService = require('../src/modules/auth/repository')(runtime);
    await authService.createReset(uid, 'a'.repeat(64));
    const reset = await authService.resetPassword(
      'a'.repeat(64),
      await bcrypt.hash('NovaSenha789', 4),
    );
    assert.ok(reset);

    await assert.rejects(
      runtime.query('select * from schema_migrations'),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query(
        "insert into schema_migrations(version) values('runtime-must-not-write')",
      ),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query("update usuarios set perfil='admin' where id=$1", [uid]),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query("update prioridades set nome='Alterado' where id=$1", [
        ids.prioridade,
      ]),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query(
        "update usuarios set ativo=false where id=$1",
        [uid],
      ),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query('create table nao_pode (id int)'),
      (e) => e.code === '42501',
    );
    await assert.rejects(
      runtime.query('alter table usuarios add column nao_pode int'),
      (e) => e.code === '42501',
    );
  } finally {
    await runtime.end();
    await dropRuntimeRole(admin, user);
  }
});
