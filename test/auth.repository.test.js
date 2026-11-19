const test = require('node:test');
const assert = require('node:assert/strict');
const makeRepository = require('../src/modules/auth/repository');

const fakeDb = (rows = [{ id: 1 }]) => {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows, rowCount: rows.length };
    },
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

test('setPassword e createReset usam parâmetros (sem interpolar valores)', async () => {
  const db = fakeDb();
  const repo = makeRepository(db);

  await repo.setPassword(7, 'hash-novo');
  assert.deepEqual(db.calls[0].params, [7, 'hash-novo']);
  assert.match(db.calls[0].sql, /update usuarios set senha_hash=\$2 where id=\$1/);

  await repo.createReset(7, 'a'.repeat(64));
  assert.deepEqual(db.calls[1].params, [7, 'a'.repeat(64)]);
  assert.match(db.calls[1].sql, /interval '30 minutes'/);
});

test('findById e findByIdHash consultam apenas usuários ativos', async () => {
  const db = fakeDb([
    { id: 7, nome: 'Ana', cargo: 'Analista', email: 'ana@exemplo.com', perfil: 'analista' },
  ]);
  const repo = makeRepository(db);

  const u = await repo.findById(7);
  assert.equal(u.nome, 'Ana');
  assert.deepEqual(db.calls[0].params, [7]);
  assert.match(db.calls[0].sql, /where id=\$1 and ativo/);

  await repo.findByIdHash(7);
  assert.match(db.calls[1].sql, /senha_hash as "senhaHash"/);
});
