// Consultas fixas do catálogo. Mantidas em um mapa para serem disparadas em
// paralelo: este endpoint é chamado ao abrir o app e antes fazia 8 idas ao
// banco em série.
const QUERIES = {
  prioridades: 'select id, nome, cor, ordem from prioridades order by nome',
  status: 'select id, nome, ativo from status order by nome',
  empresas: 'select id, nome from empresas order by nome',
  areas: 'select id, nome from areas order by nome',
  sistemas: 'select id, nome from sistemas order by nome',
  categorias: 'select id, nome from categorias order by nome',
  classificacoes: 'select id, nome from classificacoes order by nome',
  usuarios: 'select id, nome from usuarios where ativo order by nome',
};

module.exports = async (app) => {
  app.addHook('onRequest', app.authenticate);
  app.get('/', async (_req, reply) => {
    const chaves = Object.keys(QUERIES);
    const resultados = await Promise.all(
      chaves.map((k) => app.db.query(QUERIES[k])),
    );
    // Catálogo muda pouco; 30 s reduzem as 8 consultas feitas a cada abertura
    // do app sem deixar a interface presa a dados antigos por muito tempo.
    reply.header('Cache-Control', 'private, max-age=30');
    return Object.fromEntries(chaves.map((k, i) => [k, resultados[i].rows]));
  });
};
