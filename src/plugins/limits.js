// Rate limit em duas camadas: IP sempre e, quando autenticado, também por
// usuário. Com RATE_LIMIT_REDIS_URL, as duas camadas usam armazenamento
// compartilhado (necessário quando há mais de uma instância da API).
const fp = require('fastify-plugin');
const rateLimit = require('@fastify/rate-limit');
const env = require('../config/env');
const AppError = require('../shared/AppError');

module.exports = fp(async (app) => {
  let redis;
  if (env.rateLimitRedisUrl) {
    const Redis = require('ioredis');
    redis = new Redis(env.rateLimitRedisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    redis.on('error', (err) =>
      app.log.error({ err }, 'Erro na conexão com o Redis do rate limit'),
    );
    app.addHook('onClose', async () => {
      await redis.quit().catch(() => {});
    });
  }

  await app.register(rateLimit, {
    global: false,
    ...(redis ? { redis } : {}),
    // indisponibilidade do store não deve derrubar a API; o erro fica no log
    skipOnError: true,
    onExceeded: (req, key) =>
      app.log.warn(
        { key, route: req.routeOptions?.url, ip: req.ip },
        'Rate limit atingido',
      ),
  });

  // Mesma resposta (headers + formato de erro) para todas as camadas de limite.
  const exceeded = (
    reply,
    { ttlInSeconds },
    max,
    message = 'Muitas requisições. Tente novamente em instantes.',
  ) => {
    reply.header('retry-after', ttlInSeconds);
    reply.header('x-ratelimit-limit', max);
    reply.header('x-ratelimit-remaining', 0);
    throw new AppError(429, message);
  };

  app.decorate(
    'rateLimitBoth',
    ({ name, ipMax, userMax, timeWindow }) => {
      const ipKey = (req) =>
        `ip:${name}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
      const ipLimiter = app.createRateLimit({
        max: ipMax,
        timeWindow,
        keyGenerator: ipKey,
      });
      const userLimiter = userMax
        ? app.createRateLimit({
            max: userMax,
            timeWindow,
            keyGenerator: (req) =>
              req.user?.id
                ? `user:${name}:${req.user.id}`
                : `ip:${name}:${req.ip || req.socket?.remoteAddress || 'unknown'}`,
          })
        : null;

      return async (req, reply) => {
        const limites = [{ limiter: ipLimiter, max: ipMax }];
        if (userLimiter && req.user?.id)
          limites.push({ limiter: userLimiter, max: userMax });

        for (const { limiter, max } of limites) {
          const r = await limiter(req);
          if (!r.isExceeded) continue;
          exceeded(reply, r, max);
        }
      };
    },
  );

  // Limite por chave arbitrária (ex.: e-mail normalizado). Roda como
  // preHandler porque depende do corpo já validado.
  app.decorate(
    'rateLimitByKey',
    ({ max, timeWindow, keyGenerator, message }) => {
      const limiter = app.createRateLimit({ max, timeWindow, keyGenerator });
      return async (req, reply) => {
        const r = await limiter(req);
        if (r.isExceeded) exceeded(reply, r, max, message);
      };
    },
  );
});
