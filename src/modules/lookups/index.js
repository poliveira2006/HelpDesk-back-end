const T = {
  prioridades: 'prioridades',
  status: 'status',
  empresas: 'empresas',
  areas: 'areas',
  sistemas: 'sistemas',
  categorias: 'categorias',
  classificacoes: 'classificacoes',
};
module.exports = async (app) => {
  app.addHook('onRequest', app.authenticate);
  app.get('/', async () => {
    const o = {};
    for (const [k, t] of Object.entries(T))
      o[k] = (await app.db.query(`select * from ${t} order by nome`)).rows;
    o.usuarios = (
      await app.db.query(
        'select id, nome from usuarios where ativo order by nome',
      )
    ).rows;
    return o;
  });
};
