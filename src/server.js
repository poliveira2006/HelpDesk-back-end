const env = require('./config/env');

(async () => {
  const app = await require('./app')();
  // o listen só "falha" quando esperado; sem await, porta ocupada virava
  // unhandledRejection e o processo ficava de pé sem servir nada
  await app.listen({ port: env.port, host: '0.0.0.0' });

  for (const sinal of ['SIGINT', 'SIGTERM'])
    process.on(sinal, () => app.close().then(() => process.exit(0)));
})().catch((e) => {
  console.error(
    'Falha ao iniciar:',
    e.message,
    '| causa:',
    e.cause?.message || e,
  );
  process.exit(1);
});
