const env = require('./config/env');
require('./app')()
  .then((app) => {
    app.listen({ port: env.port, host: '0.0.0.0' });
    for (const s of ['SIGINT', 'SIGTERM'])
      process.on(s, () => app.close().then(() => process.exit(0)));
  })
  .catch((e) => {
    console.error(
      'Falha ao iniciar:',
      e.message,
      '| causa:',
      e.cause?.message || e,
    );
    process.exit(1);
  });
