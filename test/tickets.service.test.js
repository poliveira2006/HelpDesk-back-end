const test = require('node:test');
const assert = require('node:assert/strict');
const makeService = require('../src/modules/tickets/service');
const { EXPORT_COLUMNS } = require('../src/modules/tickets/columns');
const AppError = require('../src/shared/AppError');

const admin = { id: 1, perfil: 'admin' };
const analista = { id: 2, perfil: 'analista' };
const solicitante = { id: 3, perfil: 'usuario' };

const repo = (over = {}) => ({
  stats: async () => ({ ativos: 1, resolvidos: 2, atrasados: 0, recentes: [] }),
  resolutions: async () => [],
  list: async () => ({ total: 0, items: [] }),
  exportRows: async () => [],
  findById: async () => null,
  messages: async () => [],
  create: async () => 10,
  update: async () => 1,
  remove: async () => 1,
  assign: async () => ({ id: 5, titulo: 'Ticket' }),
  ...over,
});

const expectError = (promise, status, message) =>
  assert.rejects(promise, (e) => {
    assert.ok(e instanceof AppError, 'deve ser AppError');
    assert.equal(e.status, status);
    if (message) assert.match(e.message, message);
    return true;
  });

test('list obriga solicitante ao escopo "meus" e preserva o escopo da equipe', async () => {
  let capturado;
  const svc = makeService(
    repo({
      list: async (f, uid) => {
        capturado = { f, uid };
        return { total: 0, items: [] };
      },
    }),
  );

  const r = await svc.list({ scope: 'todos', page: 2, pageSize: 10 }, solicitante);
  assert.equal(capturado.f.scope, 'meus');
  assert.equal(capturado.uid, 3);
  assert.equal(r.page, 2);
  assert.equal(r.pageSize, 10);

  await svc.list({ scope: 'todos', page: 1, pageSize: 20 }, admin);
  assert.equal(capturado.f.scope, 'todos');
});

test('get: 404, 403 para não envolvido e filtro de notas internas', async () => {
  const svc = makeService(
    repo({
      findById: async (id) =>
        id === 1
          ? { id: 1, solicitanteId: 3, responsavelId: null }
          : undefined,
      messages: async () => [
        { texto: 'pública', publico: true },
        { texto: 'interna', publico: false },
      ],
    }),
  );

  await expectError(svc.get(99, solicitante), 404, /não encontrado/);
  await expectError(svc.get(1, { id: 4, perfil: 'usuario' }), 403, /Sem permissão/);

  const proprio = await svc.get(1, solicitante);
  assert.equal(proprio.mensagens.length, 1);
  assert.equal(proprio.mensagens[0].texto, 'pública');

  const equipe = await svc.get(1, admin);
  assert.equal(equipe.mensagens.length, 2);
});

test('create: solicitante não define responsável e não cria nota interna', async () => {
  let payload;
  let uid;
  const svc = makeService(
    repo({
      create: async (b, id) => {
        payload = b;
        uid = id;
        return 10;
      },
    }),
  );

  const r = await svc.create(
    { titulo: 'Erro', responsavelId: 9, publico: false },
    solicitante,
  );

  assert.equal(r.id, 10);
  assert.equal(uid, 3);
  assert.equal(payload.responsavelId, null);
  assert.equal(payload.publico, true);

  await svc.create({ titulo: 'Erro', responsavelId: 9, publico: false }, analista);
  assert.equal(payload.responsavelId, 9);
  assert.equal(payload.publico, false);
});

test('update: solicitante só envia comentário e ele fica público', async () => {
  let recebido;
  const svc = makeService(
    repo({
      findById: async () => ({ id: 1, solicitanteId: 3, responsavelId: null }),
      update: async (id, campos, comentario, publico, uid) => {
        recebido = { id, campos, comentario, publico, uid };
        return 1;
      },
    }),
  );

  await svc.update(1, { comentario: '  oi  ', publico: false }, solicitante);
  assert.deepEqual(recebido.campos, {});
  assert.equal(recebido.comentario, 'oi');
  assert.equal(recebido.publico, true);
  assert.equal(recebido.uid, 3);

  await expectError(
    svc.update(1, { titulo: 'novo' }, solicitante),
    403,
    /não podem alterar campos/,
  );
  await expectError(svc.update(1, { comentario: '   ' }, solicitante), 400, /Envie um comentário/);
});

test('update: não envolvido é bloqueado e equipe altera campos', async () => {
  let recebido;
  const svc = makeService(
    repo({
      findById: async () => ({ id: 1, solicitanteId: 3, responsavelId: null }),
      update: async (id, campos, comentario, publico, uid) => {
        recebido = { campos, comentario, publico, uid };
        return 1;
      },
    }),
  );

  await expectError(
    svc.update(1, { comentario: 'oi' }, { id: 4, perfil: 'usuario' }),
    403,
    /Sem permissão/,
  );

  await svc.update(1, { statusId: 2, comentario: 'feito' }, admin);
  assert.deepEqual(recebido.campos, { statusId: 2 });
  assert.equal(recebido.comentario, 'feito');
  assert.equal(recebido.uid, 1);
});

test('remove: somente equipe e 404 quando o registro não existe', async () => {
  const svc = makeService(
    repo({
      findById: async () => ({ id: 1, solicitanteId: 3, responsavelId: null }),
    }),
  );

  await expectError(svc.remove(1, solicitante), 403, /Sem permissão/);
  assert.deepEqual(await svc.remove(1, admin), { ok: true });

  const vazio = makeService(repo());
  await expectError(vazio.remove(99, admin), 404, /não encontrado/);
});

test('work atribui o ticket ao usuário ou devolve 404', async () => {
  const svc = makeService(repo());
  assert.deepEqual(await svc.work(5, 7), { id: 5, titulo: 'Ticket' });

  const vazio = makeService(repo({ assign: async () => undefined }));
  await expectError(vazio.work(99, 7), 404, /não encontrado/);
});

test('exportCsv monta UTF-8 BOM, cabeçalho completo e escapa fórmulas/aspas', async () => {
  const svc = makeService(
    repo({
      exportRows: async () => [
        {
          id: 1,
          prioridade: 'Alta',
          cor: '#ed5565',
          titulo: 'A;B',
          criadoEm: new Date('2026-01-02T03:04:05.000Z'),
          alteradoEm: null,
          previsaoSolucao: null,
          sistema: 'ERP',
          status: 'Aberto',
          categoria: 'Erro',
          empresa: 'Matriz',
          responsavel: null,
          solicitante: 'Ana',
          classificacao: 'Incidente',
          resolvidoEm: null,
        },
      ],
    }),
  );

  const csv = await svc.exportCsv({}, 1);
  assert.ok(csv.startsWith('\ufeff'));
  const linhas = csv.slice(1).split('\r\n');
  assert.equal(linhas[0], EXPORT_COLUMNS.join(';'));
  assert.ok(linhas[1].includes('"A;B"'));
  assert.ok(linhas[1].includes('"2026-01-02T03:04:05.000Z"'));

  const formula = makeService(
    repo({
      exportRows: async () => [
        { id: 1, titulo: '=1+1', solicitante: 'diz "oi"' },
      ],
    }),
  );
  const csvFormula = await formula.exportCsv({}, 1);
  assert.ok(csvFormula.includes('"\'=1+1"'));
  assert.ok(csvFormula.includes('"diz ""oi"""'));

  const vazio = makeService(repo());
  assert.equal(
    await vazio.exportCsv({}, 1),
    '\ufeff' + EXPORT_COLUMNS.join(';'),
  );
});

test('stats e resolutions: equipe vê global, demais veem só os próprios', async () => {
  const chamadas = [];
  const svc = makeService(
    repo({
      stats: async (dias, uid) => {
        chamadas.push(['stats', uid]);
        return { dias, uid };
      },
      resolutions: async (uid) => {
        chamadas.push(['resolutions', uid]);
        return [{ mes: '2026-01', total: 1 }];
      },
    }),
  );

  // equipe => sem filtro (null = panorama global)
  assert.deepEqual(await svc.stats('7', { id: 1, perfil: 'admin' }), {
    dias: '7',
    uid: null,
  });
  assert.deepEqual(await svc.resolutions({ id: 1, perfil: 'analista' }), [
    { mes: '2026-01', total: 1 },
  ]);

  // usuário comum => restrito ao próprio id
  assert.deepEqual(await svc.stats('7', { id: 42, perfil: 'usuario' }), {
    dias: '7',
    uid: 42,
  });
  await svc.resolutions({ id: 42, perfil: 'usuario' });

  assert.deepEqual(chamadas, [
    ['stats', null],
    ['resolutions', null],
    ['stats', 42],
    ['resolutions', 42],
  ]);
});
