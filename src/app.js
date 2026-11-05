const Fastify = require('fastify'),
  env = require('./config/env'),
  AppError = require('./shared/AppError');
module.exports = async () => {
  const app = Fastify({
    logger: env.isProd ? true : { transport: { target: 'pino-pretty' } },
  });
  await app.register(require('@fastify/helmet'));
  await app.register(require('@fastify/cors'), {
    origin: env.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(require('@fastify/rate-limit'), { global: false });
  await app.register(require('./plugins/db'));
  await app.register(require('./plugins/auth'));
  app.get('/health', async () => ({ ok: true }));
  await app.register(require('./modules/auth'), { prefix: '/api/v1/auth' });
  await app.register(require('./modules/lookups'), {
    prefix: '/api/v1/lookups',
  });
  await app.register(require('./modules/tickets'), {
    prefix: '/api/v1/tickets',
  });
  app.setNotFoundHandler((_q, r) =>
    r.code(404).send({ erro: 'Rota não encontrada' }),
  );
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError)
      return reply
        .code(err.status)
        .send({ erro: err.message, detalhes: err.details });
    if (err.validation)
      return reply.code(400).send({
        erro: 'Dados inválidos',
        detalhes: err.validation.map((v) =>
          `${v.instancePath || v.params?.missingProperty || ''} ${v.message}`.trim(),
        ),
      });
    // erros comuns do PostgreSQL viram 4xx, não 500
    const PG = {
      23503: [400, 'Referência inválida: id não existe'],
      23505: [409, 'Registro duplicado'],
      23514: [400, 'Violação de regra de integridade'],
      23502: [400, 'Campo obrigatório ausente'],
      22007: [400, 'Data inválida'],
      22008: [400, 'Data inválida'],
      '22P02': [400, 'Valor inválido'],
    };
    if (err.code && PG[err.code]) {
      const [code, msg] = PG[err.code];
      return reply.code(code).send({ erro: msg });
    }
    const code = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (code === 500) req.log.error(err);
    reply
      .code(code)
      .send({ erro: code === 500 ? 'Erro interno' : err.message });
  });
  return app;
};
