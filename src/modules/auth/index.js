const mail = require('../../shared/mail');
const env = require('../../config/env');
module.exports = async (app) => {
  const ctl = require('./controller')(
    require('./service')(require('./repository')(app.db), {
      sign: (p) => app.jwt.sign(p),
      mail,
      log: app.log,
    }),
  );
  const rl = { rateLimit: env.rateLimits.auth };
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
    { config: rl, schema: body({ email }, ['email']) },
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
