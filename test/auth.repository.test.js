const test = require('node:test');
const assert = require('node:assert/strict');
const makeRepository = require('../src/modules/auth/repository');
const AppError = require('../src/shared/AppError');

const fakeDb = (rows = [{ id: 1 }]) => {
  const calls = [];
  const client = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows, rowCount: rows.length };
    },
    release: () => {},
  };
  return {
    calls,
    query: client.query,
    connect: async () => client,
  };
};

// Cliente com respostas em sequência, para testar a transação de reset.
const sequenceDb = (responses) => {
  const calls = [];
  let i = 0;
  const client = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(sql.trim())) return { rows: [] };
      const r = responses[i++] ?? { rows: [], rowCount: 0 };
      return { rows: r.rows || [], rowCount: r.rowCount ?? (r.rows || []).length };
    },
    release: () => {},
  };
  return {
    calls,
    query: client.query,
    connect: async () => client,
  };
};

test('findByEmail normaliza espaços e maiúsculas antes da consulta', async () => {
  const db = fakeDb([{ id: 7 }]);
  const repo = makeRepository(db);

  const r = await repo.findByEmail('  ANA@Exemplo.COM ');

  assert.equal(r.id, 7);
  assert.equal(db.calls.length, 1);
  assert.deepEqual(db.calls[0].params, ['ana@exemplo.com']);
  assert.match(db.calls[0].sql, /where email=\$1 and ativo/);
});

test('findByEmail vazio não consulta o banco', async () => {
  const db = fakeDb();
  const repo = makeRepository(db);

  assert.equal(await repo.findByEmail('   '), null);
  assert.equal(await repo.findByEmail(null), null);
  assert.equal(db.calls.length, 0);
});

test('setPassword incrementa token_version no mesmo UPDATE', async () => {
  const db = fakeDb();
  const repo = makeRepository(db);

  const r = await repo.setPassword(7, 'hash-novo');

  assert.equal(r.rowCount, 1);
  assert.deepEqual(db.calls[0].params, [7, 'hash-novo']);
  assert.match(db.calls[0].sql, /senha_hash=\$2/);
  assert.match(db.calls[0].sql, /token_version=token_version\+1/);
  assert.match(db.calls[0].sql, /where id=\$1 and ativo/);
});

test('createReset invalida links antigos e insere o novo na mesma transação', async () => {
  const db = fakeDb([{ id: 9 }]);
  const repo = makeRepository(db);

  await repo.createReset(7, 'a'.repeat(64));

  assert.match(db.calls[0].sql, /^BEGIN$/i);
  assert.match(db.calls[1].sql, /update password_resets set usado=true/);
  assert.deepEqual(db.calls[1].params, [7]);
  assert.match(db.calls[2].sql, /insert into password_resets/);
  assert.deepEqual(db.calls[2].params, [7, 'a'.repeat(64)]);
  assert.match(db.calls[3].sql, /^COMMIT$/i);
});

test('resetPassword consome o token condicionalmente e altera a senha', async () => {
  const db = sequenceDb([
    { rows: [{ id: 1, usuarioId: 7 }], rowCount: 1 },
    { rows: [{ id: 7 }], rowCount: 1 },
  ]);
  const repo = makeRepository(db);

  const r = await repo.resetPassword('b'.repeat(64), 'hash-nova');

  assert.deepEqual(r, { id: 1, usuarioId: 7 });
  const updateReset = db.calls.find((c) =>
    /update password_resets/.test(c.sql),
  );
  assert.match(updateReset.sql, /set usado=true/);
  assert.match(updateReset.sql, /where token_hash=\$1 and not usado/);
  assert.match(updateReset.sql, /expira>now\(\)/);
  assert.match(updateReset.sql, /returning/);
  assert.deepEqual(updateReset.params, ['b'.repeat(64)]);
  const updateUser = db.calls.find((c) => /update usuarios/.test(c.sql));
  assert.match(updateUser.sql, /token_version=token_version\+1/);
  assert.match(updateUser.sql, /where id=\$1 and ativo/);
  assert.match(db.calls.at(-1).sql, /^COMMIT$/i);
});

test('resetPassword rejeita token já usado, expirado ou inexistente', async () => {
  const db = sequenceDb([{ rows: [], rowCount: 0 }]);
  const repo = makeRepository(db);

  assert.equal(await repo.resetPassword('c'.repeat(64), 'hash'), null);
  assert.match(db.calls.at(-1).sql, /^COMMIT$/i);
});

test('resetPassword faz rollback quando o usuário está inativo', async () => {
  const db = sequenceDb([
    { rows: [{ id: 1, usuarioId: 7 }], rowCount: 1 },
    { rows: [], rowCount: 0 },
  ]);
  const repo = makeRepository(db);

  await assert.rejects(
    repo.resetPassword('d'.repeat(64), 'hash'),
    (e) => e instanceof AppError && e.status === 400,
  );
  assert.match(db.calls.at(-1).sql, /^ROLLBACK$/i);
});
