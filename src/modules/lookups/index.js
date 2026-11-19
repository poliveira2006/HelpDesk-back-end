// Consultas fixas do catálogo. Mantidas em um mapa para serem disparadas em
// paralelo: este endpoint é chamado ao abrir o app e antes fazia 8 idas ao
// banco em série.
const QUERIES = {
  prioridades: 'select * from prioridades order by nome',
  status: 'select * from status order by nome',
  empresas: 'select * from empresas order by nome',
  areas: 'select * from areas order by nome',
  sistemas: 'select * from sistemas order by nome',
  categorias: 'select * from categorias order by nome',
  classificacoes: 'select * from classificacoes order by nome',
  usuarios: 'select id, nome from usuarios where ativo order by nome',
};

module.exports = async (app) => {
  app.addHook('onRequest', app.authenticate);
  app.get('/', async () => {
    const chaves = Object.keys(QUERIES);
    const resultados = await Promise.all(
      chaves.map((k) => app.db.query(QUERIES[k])),
    );
    return Object.fromEntries(chaves.map((k, i) => [k, resultados[i].rows]));
  });
};
