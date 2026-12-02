const env = require('../../config/env');
const id = { type: 'integer', minimum: 1 },
  date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const ids = (ks) => Object.fromEntries(ks.map((k) => [k, id]));
const query = {
  type: 'object',
  properties: {
    scope: {
      type: 'string',
      enum: ['meus', 'ativos', 'todos'],
      default: 'todos',
    },
    titulo: { type: 'string', maxLength: 200 },
    semPrevisao: { type: 'string', enum: ['1'] },
    page: { type: 'integer', minimum: 1, default: 1 },
    pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    ...ids([
      'numero',
      'prioridade',
      'status',
      'empresa',
      'area',
      'responsavel',
      'solicitante',
      'sistema',
      'categoria',
      'classificacao',
    ]),
    ...Object.fromEntries(
      ['criacao', 'alteracao', 'previsao', 'resolucao'].flatMap((k) => [
        [k + 'De', date],
        [k + 'Ate', date],
      ]),
    ),
  },
};
const nid = { type: ['integer', 'null'], minimum: 1 };
const base = {
  comentario: { type: 'string', maxLength: 10000 },
  publico: { type: 'boolean' },
};
const create = {
  type: 'object',
  additionalProperties: false,
  required: [
    'titulo',
    'descricao',
    'prioridadeId',
    'empresaId',
    'areaId',
    'sistemaId',
    'categoriaId',
  ],
  properties: {
    titulo: { type: 'string', minLength: 1, maxLength: 250 },
    descricao: { type: 'string', minLength: 1, maxLength: 10000 },
    ...ids(['prioridadeId', 'empresaId', 'areaId', 'sistemaId', 'categoriaId']),
    responsavelId: nid,
    ...base,
  },
};
const update = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    titulo: { type: 'string', minLength: 1, maxLength: 250 },
    descricao: { type: 'string', minLength: 1, maxLength: 10000 },
    prioridadeId: id,
    statusId: id,
    responsavelId: nid,
    classificacaoId: nid,
    previsaoSolucao: {
      type: ['string', 'null'],
      maxLength: 40,
      pattern:
        '^\\d{4}-\\d{2}-\\d{2}([T ]\\d{2}:\\d{2}(:\\d{2})?(\\.\\d{1,6})?(Z|[+-]\\d{2}(:?\\d{2})?)?)?$',
    },
    ...base,
  },
};
const params = { type: 'object', properties: { id }, required: ['id'] };
const statsQuery = {
  type: 'object',
  properties: {
    dias: { type: 'string', enum: ['1', '7', '30', '90', '365'], default: '7' },
  },
};
module.exports = async (app) => {
  const ctl = require('./controller')(
    require('./service')(require('./repository')(app.db)),
  );
  const limit = (name, cfg) =>
    app.rateLimitBoth({ name: `tickets-${name}`, ...cfg });

  const statsLimit = limit('stats', env.rateLimits.stats);
  const exportLimit = limit('export', env.rateLimits.export);
  const listLimit = limit('list', env.rateLimits.list);
  const writeLimit = limit('write', env.rateLimits.write);

  app.addHook('onRequest', app.authenticate);
  const staff = app.authorize('analista', 'admin');
  app.get(
    '/stats',
    { schema: { querystring: statsQuery }, preHandler: statsLimit },
    ctl.stats,
  );
  app.get('/stats/resolucoes', { preHandler: statsLimit }, ctl.resolutions);
  app.get(
    '/export',
    { schema: { querystring: query }, preHandler: [staff, exportLimit] },
    ctl.exportCsv,
  );
  app.get(
    '/',
    { schema: { querystring: query }, preHandler: listLimit },
    ctl.list,
  );
  app.get(
    '/:id',
    { schema: { params }, preHandler: listLimit },
    ctl.get,
  );
  app.post('/', { schema: { body: create }, preHandler: writeLimit }, ctl.create);
  app.put(
    '/:id',
    { schema: { params, body: update }, preHandler: writeLimit },
    ctl.update,
  );
  app.delete(
    '/:id',
    { schema: { params }, preHandler: [staff, writeLimit] },
    ctl.remove,
  );
  app.post(
    '/:id/trabalhar',
    { schema: { params }, preHandler: [staff, writeLimit] },
    ctl.work,
  );
};
