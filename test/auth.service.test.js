const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const makeService = require('../src/modules/auth/service');
const AppError = require('../src/shared/AppError');

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');

const repo = (over = {}) => ({
  findByEmail: async () => null,
  findById: async () => null,
  findByIdHash: async () => null,
  setPassword: async () => ({ rowCount: 1 }),
  bumpTokenVersion: async () => ({ rowCount: 1 }),
  createReset: async () => {},
  resetPassword: async () => null,
  ...over,
});

const service = (over = {}, deps = {}) =>
  makeService(repo(over), {
    sign: () => 'token-fake',
    mail: { sendReset: async () => {} },
    log: { error: () => {} },
    ...deps,
  });

const user = async (senha = 'correta') => ({
  id: 7,
  nome: 'Ana',
  cargo: 'Analista',
  email: 'ana@exemplo.com',
  perfil: 'analista',
  token_version: 0,
  senha_hash: await bcrypt.hash(senha, 4),
});

const expectError = (promise, status, message) =>
  assert.rejects(promise, (e) => {
    assert.ok(e instanceof AppError, 'deve ser AppError');
    assert.equal(e.status, status);
    if (message) assert.match(e.message, message);
    return true;
  });

test('login válido devolve token e usuário sem o hash da senha', async () => {
  const u = await user();
  let assinado;
  const svc = service(
    { findByEmail: async () => u },
    {
      sign: (payload) => {
        assinado = payload;
        return 'token-123';
      },
    },
  );

  const r = await svc.login({ email: 'ana@exemplo.com', senha: 'correta' });

  assert.equal(r.token, 'token-123');
  assert.deepEqual(assinado, {
    id: 7,
    nome: 'Ana',
    perfil: 'analista',
    tv: 0,
  });
  assert.equal(r.user.email, 'ana@exemplo.com');
  assert.equal('senha_hash' in r.user, false);
});

test('login com senha errada devolve 401 sem revelar o motivo', async () => {
  const u = await user();
  const svc = service({ findByEmail: async () => u });
  await expectError(
    svc.login({ email: 'ana@exemplo.com', senha: 'errada' }),
    401,
    /Usuário ou senha incorretos/,
  );
});

test('login com e-mail inexistente devolve o mesmo 401', async () => {
  const svc = service();
  await expectError(
    svc.login({ email: 'ninguem@exemplo.com', senha: 'qualquer' }),
    401,
    /Usuário ou senha incorretos/,
  );
});

test('me devolve o perfil ou 404 quando o usuário sumiu', async () => {
  const svc = service({
    findById: async (id) =>
      id === 7
        ? { id: 7, nome: 'Ana', cargo: 'Analista', email: 'ana@exemplo.com', perfil: 'analista' }
        : undefined,
  });

  assert.equal((await svc.me(7)).user.nome, 'Ana');
  await expectError(svc.me(99), 404, /não encontrado/);
});

test('logout incrementa token_version e devolve 401 se o usuário sumiu', async () => {
  let incrementado;
  const svc = service({
    bumpTokenVersion: async (id) => {
      incrementado = id;
      return { rowCount: 1 };
    },
  });

  await svc.logout(7);
  assert.equal(incrementado, 7);

  const inativo = service({
    bumpTokenVersion: async () => ({ rowCount: 0 }),
  });
  await expectError(inativo.logout(7), 401, /Sessão inválida/);
});

test('trocarSenha valida a senha atual e grava a nova com bcrypt', async () => {
  const atual = await user('atual');
  let salvo;
  const svc = service({
    findByIdHash: async () => ({ id: 7, senhaHash: atual.senha_hash }),
    setPassword: async (id, hash) => {
      salvo = { id, hash };
      return { rowCount: 1 };
    },
  });

  await expectError(
    svc.trocarSenha(7, { senhaAtual: 'errada', novaSenha: 'nova-senha' }),
    401,
    /Senha atual incorreta/,
  );

  await svc.trocarSenha(7, { senhaAtual: 'atual', novaSenha: 'nova-senha' });
  assert.equal(salvo.id, 7);
  assert.equal(await bcrypt.compare('nova-senha', salvo.hash), true);
});

test('forgot cria token de 64 hex e envia o token bruto por e-mail', async () => {
  let reset;
  let enviado;
  const svc = service(
    {
      findByEmail: async () => ({ id: 7, email: 'ana@exemplo.com' }),
      createReset: async (uid, hash) => {
        reset = { uid, hash };
      },
    },
    {
      mail: {
        sendReset: async (to, token) => {
          enviado = { to, token };
        },
      },
    },
  );

  await svc.forgot({ email: 'ana@exemplo.com' });

  assert.equal(reset.uid, 7);
  assert.match(reset.hash, /^[a-f0-9]{64}$/);
  assert.match(enviado.token, /^[a-f0-9]{64}$/);
  assert.equal(sha(enviado.token), reset.hash);
  assert.equal(enviado.to, 'ana@exemplo.com');
});

test('forgot de e-mail inexistente não cria token nem envia e-mail', async () => {
  let chamou = false;
  const svc = service(
    {},
    {
      mail: {
        sendReset: async () => {
          chamou = true;
        },
      },
    },
  );

  await svc.forgot({ email: 'ninguem@exemplo.com' });
  assert.equal(chamou, false);
});

test('reset inválido devolve 400 e reset válido grava a nova senha', async () => {
  let gravado;
  const svc = service({
    resetPassword: async (hash, senhaHash) => {
      gravado = { hash, senhaHash };
      return hash === sha('a'.repeat(64)) ? { id: 1 } : null;
    },
  });

  await expectError(
    svc.reset({ token: 'b'.repeat(64), senha: 'nova-senha' }),
    400,
    /inválido ou expirado/,
  );

  await svc.reset({ token: 'a'.repeat(64), senha: 'nova-senha' });
  assert.equal(gravado.hash, sha('a'.repeat(64)));
  assert.equal(await bcrypt.compare('nova-senha', gravado.senhaHash), true);
});
