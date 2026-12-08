const env = require('./config/env');

let app;
let encerrando = false;

// Encerra a aplicação com um teto de tempo: se o banco ou o Redis não
// responderem, o processo não fica preso indefinidamente.
async function encerrar(sinal) {
  if (encerrando) return;
  encerrando = true;
  console.log(`[server] ${sinal} recebido; encerrando...`);

  if (!app) {
    process.exit(0);
    return;
  }

  let timer;
  try {
    await Promise.race([
      app.close(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('timeout ao encerrar a aplicação')),
          10000,
        );
        timer.unref();
      }),
    ]);
    clearTimeout(timer);
    process.exit(0);
  } catch (err) {
    clearTimeout(timer);
    console.error('[server] Falha ao encerrar:', err.message);
    process.exit(1);
  }
}

for (const sinal of ['SIGINT', 'SIGTERM'])
  process.on(sinal, () => encerrar(sinal));

process.on('unhandledRejection', (motivo) => {
  console.error('[server] Promise rejeitada sem tratamento:', motivo);
  encerrar('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  console.error('[server] Exceção não tratada:', err);
  encerrar('uncaughtException');
});

(async () => {
  app = await require('./app')();
  // o listen só "falha" quando esperado; sem await, porta ocupada virava
  // unhandledRejection e o processo ficava de pé sem servir nada
  await app.listen({ port: env.port, host: '0.0.0.0' });
})().catch((e) => {
  console.error(
    'Falha ao iniciar:',
    e.message,
    '| causa:',
    e.cause?.message || e,
  );
  process.exit(1);
});
