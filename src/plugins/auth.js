const fp = require('fastify-plugin'),
  env = require('../config/env'),
  AppError = require('../shared/AppError');

module.exports = fp(async (app) => {
  await app.register(require('@fastify/jwt'), {
    secret: env.jwtSecret,
    sign: { expiresIn: '8h' },
  });

  app.decorate('authenticate', async (req) => {
    try {
      await req.jwtVerify();
    } catch {
      throw new AppError(401, 'Não autenticado');
    }
  });

  app.decorate('authorize', (...perfis) => async (req) => {
    if (!req.user || !req.user.perfil) {
      throw new AppError(401, 'Não autenticado');
    }

    if (!perfis.includes(req.user.perfil)) {
      throw new AppError(403, 'Sem permissão');
    }
  });
});
