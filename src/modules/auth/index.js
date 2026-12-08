const crypto = require('crypto');
const mail = require('../../shared/mail');
const env = require('../../config/env');

// Limite por destinatário no /forgot. O hash evita guardar o e-mail em claro no
// store (Redis/local) e o lowercase impede que variantes de caixa escapem do
// limite. O IP continua limitado pela configuração padrão da rota.
const forgotEmailKey = (req) => {
  const email = String(req.body?.email || '')
    .trim()
    .toLowerCase();
  if (!email)
    return `ip:forgot:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  return `forgot:email:${crypto.createHash('sha256').update(email).digest('hex')}`;
};

module.exports = async (app) => {
  const ctl = require('./controller')(
    require('./service')(require('./repository')(app.db), {
      sign: (p) => app.jwt.sign(p),
      mail,
      log: app.log,
    }),
  );
  const rl = { rateLimit: env.rateLimits.auth };
  const forgotEmailLimit = app.rateLimitByKey({
    max: env.rateLimits.forgotEmail.max,
    timeWindow: env.rateLimits.forgotEmail.timeWindow,
    keyGenerator: forgotEmailKey,
    message:
      'Muitas solicitações de recuperação para este e-mail. Tente novamente mais tarde.',
  });
  const body = (props, required) => ({
    body: {
      type: 'object',
      properties: props,
      required,
      additionalProperties: false,
    },
  });
  const email = { type: 'string', format: 'email', maxLength: 200 };
  app.get('/me', { preHandler: app.authenticate }, ctl.me);
  app.post(
    '/logout',
    { preHandler: app.authenticate, config: rl },
    ctl.logout,
  );
  app.post(
    '/trocar-senha',
    {
      preHandler: app.authenticate,
      config: rl,
      schema: body(
        {
          senhaAtual: { type: 'string', minLength: 1, maxLength: 200 },
          novaSenha: { type: 'string', minLength: 8, maxLength: 100 },
        },
        ['senhaAtual', 'novaSenha'],
      ),
    },
    ctl.trocarSenha,
  );
  app.post(
    '/login',
    {
      config: rl,
      schema: body(
        { email, senha: { type: 'string', minLength: 1, maxLength: 200 } },
        ['email', 'senha'],
      ),
    },
    ctl.login,
  );
  app.post(
    '/forgot',
    {
      config: rl,
      // preHandler: o body (e-mail) já passou pela validação do schema.
      preHandler: forgotEmailLimit,
      schema: body({ email }, ['email']),
    },
    ctl.forgot,
  );
  app.post(
    '/reset',
    {
      config: rl,
      schema: body(
        {
          token: { type: 'string', minLength: 64, maxLength: 64 },
          senha: { type: 'string', minLength: 8, maxLength: 100 },
        },
        ['token', 'senha'],
      ),
    },
    ctl.reset,
  );
};
