const Fastify = require('fastify'),
  env = require('./config/env'),
  AppError = require('./shared/AppError');

const PG_ERRORS = {
  23503: [400, 'Referência inválida: id não existe'],
  23505: [409, 'Registro duplicado'],
  23514: [400, 'Violação de regra de integridade'],
  23502: [400, 'Campo obrigatório ausente'],
  22007: [400, 'Data inválida'],
  22008: [400, 'Data inválida'],
  '22P02': [400, 'Valor inválido'],
};

module.exports = async () => {
  const app = Fastify({
    // atrás do proxy do Render: confia no X-Forwarded-For para o rate limit
    // usar o IP real do cliente (senão todos compartilham o IP do proxy)
    trustProxy: env.trustProxy,
    logger: env.isProd ? true : { transport: { target: 'pino-pretty' } },
  });

  // Precisa ser registrado ANTES dos módulos: cada plugin herda o handler no
  // momento em que é criado. Setando depois, as rotas dos módulos usariam o
  // formato padrão do Fastify ({statusCode,error,message}) em vez de {erro}.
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
    if (err.code && PG_ERRORS[err.code]) {
      const [code, msg] = PG_ERRORS[err.code];
      return reply.code(code).send({ erro: msg });
    }
    const code = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (code === 500) req.log.error(err);
    reply
      .code(code)
      .send({ erro: code === 500 ? 'Erro interno' : err.message });
  });

  await app.register(require('@fastify/helmet'));
  await app.register(require('@fastify/cors'), {
    origin: env.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(require('@fastify/rate-limit'), { global: false });
  await app.register(require('./plugins/db'));
  await app.register(require('./plugins/auth'));
  // /health/live serve para liveness (não depende do banco); /health valida o
  // banco e por isso também mantém o Supabase acordado quando monitorado.
  app.get('/health/live', async () => ({ ok: true }));
  app.get('/health', async (req, reply) => {
    try {
      await app.db.query('select 1');
      return { ok: true, db: true };
    } catch (err) {
      req.log.error(err);
      return reply.code(503).send({ ok: false, db: false });
    }
  });
  await app.register(require('./modules/auth'), { prefix: '/api/v1/auth' });
  await app.register(require('./modules/lookups'), {
    prefix: '/api/v1/lookups',
  });
  await app.register(require('./modules/tickets'), {
    prefix: '/api/v1/tickets',
  });
  return app;
};
