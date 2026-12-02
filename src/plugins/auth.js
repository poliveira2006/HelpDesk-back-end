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

    const payload = req.user || {};
    // Além da assinatura/expiração, valida o estado atual do usuário no banco.
    // O perfil usado nas autorizações vem daqui, nunca da claim antiga.
    const { rows } = await app.db.query(
      `select id, nome, cargo, email, perfil, token_version
         from usuarios
        where id=$1 and ativo`,
      [payload.id],
    );
    const user = rows[0];
    if (
      !user ||
      !Number.isInteger(payload.tv) ||
      payload.tv !== user.token_version
    ) {
      throw new AppError(
        401,
        'Sessão inválida ou expirada. Faça login novamente',
      );
    }

    req.user = {
      id: user.id,
      nome: user.nome,
      cargo: user.cargo,
      email: user.email,
      perfil: user.perfil,
    };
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
