const tx = require('../../shared/tx');
const AppError = require('../../shared/AppError');
const { SELECT_COLUMNS } = require('./columns');
const FROM = `from tickets t join prioridades p on p.id=t.prioridade_id join status st on st.id=t.status_id join empresas e on e.id=t.empresa_id
 join sistemas si on si.id=t.sistema_id join categorias c on c.id=t.categoria_id join usuarios sol on sol.id=t.solicitante_id
 left join usuarios r on r.id=t.responsavel_id left join classificacoes cl on cl.id=t.classificacao_id`;
// A contagem não precisa dos joins usados apenas para montar as colunas de
// exibição; todos os filtros referenciam tickets (t) ou status (st).
const COUNT_FROM =
  'from tickets t join status st on st.id=t.status_id';
const IDS = {
  prioridade: 'prioridade_id',
  status: 'status_id',
  empresa: 'empresa_id',
  area: 'area_id',
  responsavel: 'responsavel_id',
  solicitante: 'solicitante_id',
  sistema: 'sistema_id',
  categoria: 'categoria_id',
  classificacao: 'classificacao_id',
};
const RANGES = {
  criacao: 'criado_em',
  alteracao: 'alterado_em',
  previsao: 'previsao_solucao',
  resolucao: 'resolvido_em',
};
const UPD = {
  titulo: 'titulo',
  descricao: 'descricao',
  prioridadeId: 'prioridade_id',
  statusId: 'status_id',
  responsavelId: 'responsavel_id',
  classificacaoId: 'classificacao_id',
  previsaoSolucao: 'previsao_solucao',
};

// Resolve o status por uma chave estável, em vez de depender da ordem de
// inserção ou do nome exibido. Se o catálogo estiver incompleto, a falha fica
// explícita em vez de virar uma violação de NOT NULL no banco.
async function statusId(queryable, chave) {
  const { rows } = await queryable.query(
    'select id from status where chave=$1 order by id limit 1',
    [chave],
  );
  if (!rows[0]) throw new AppError(500, `Status "${chave}" não configurado`);
  return rows[0].id;
}

function where(f, uid) {
  const p = [],
    add = (v) => {
      p.push(v);
      return '$' + p.length;
    },
    w = ['true'];
  if (f.scope === 'ativos') w.push('st.ativo');
  if (f.scope === 'meus') {
    const u = add(uid);
    w.push(`(t.responsavel_id=${u} or t.solicitante_id=${u})`);
  }
  if (f.titulo) {
    const x = add(`%${f.titulo.replace(/[\\%_]/g, '\\$&')}%`);
    w.push(
      `(t.titulo ilike ${x} or t.descricao ilike ${x} or exists(select 1 from ticket_mensagens m where m.ticket_id=t.id and m.texto ilike ${x}))`,
    );
  }
  if (f.numero) w.push(`t.id=${add(f.numero)}`);
  for (const [k, c] of Object.entries(IDS))
    if (f[k]) w.push(`t.${c}=${add(f[k])}`);
  for (const [k, c] of Object.entries(RANGES)) {
    if (f[k + 'De']) w.push(`t.${c}>=${add(f[k + 'De'])}::date`);
    if (f[k + 'Ate']) w.push(`t.${c}<(${add(f[k + 'Ate'])}::date+1)`);
  }
  if (f.semPrevisao) w.push('t.previsao_solucao is null');
  return { sql: w.join(' and '), p };
}
module.exports = (db) => ({
  // uid = null => visão global (equipe); uid => apenas tickets do próprio usuário
  async stats(dias, uid = null) {
    const own = uid ? '(t.responsavel_id=$1 or t.solicitante_id=$1)' : 'true';
    const ownParams = uid ? [uid] : [];
    const [cnt, recentes] = await Promise.all([
      // totais gerais: o período selecionado afeta apenas a lista de recentes
      db.query(
        `select count(*) filter (where st.ativo)::int ativos, count(*) filter (where not st.ativo)::int resolvidos,
          count(*) filter (where st.ativo and t.previsao_solucao is not null and t.previsao_solucao < now())::int atrasados
        from tickets t join status st on st.id=t.status_id
        where ${own}`,
        ownParams,
      ),
      db.query(
        `select t.id, p.nome as prioridade, p.cor, t.titulo, t.alterado_em as "alteradoEm", t.criado_em as "criadoEm", st.nome as status
        from tickets t join prioridades p on p.id=t.prioridade_id join status st on st.id=t.status_id
        where t.alterado_em >= now() - $1::int * interval '1 day'
          ${uid ? 'and (t.responsavel_id=$2 or t.solicitante_id=$2)' : ''}
        order by t.alterado_em desc limit 5`,
        uid ? [dias, uid] : [dias],
      ),
    ]);
    return {
      ativos: cnt.rows[0].ativos,
      resolvidos: cnt.rows[0].resolvidos,
      atrasados: cnt.rows[0].atrasados,
      recentes: recentes.rows,
    };
  },
  resolutions: async (uid = null) =>
    (
      await db.query(
        `select to_char(g.mes, 'YYYY-MM') as mes, count(t.id)::int as total
           from generate_series(
             date_trunc('month', now()) - interval '11 months',
             date_trunc('month', now()),
             interval '1 month'
           ) g(mes)
           left join tickets t
             on t.resolvido_em >= g.mes
            and t.resolvido_em < g.mes + interval '1 month'
            ${uid ? 'and (t.responsavel_id=$1 or t.solicitante_id=$1)' : ''}
          group by g.mes
          order by g.mes`,
        uid ? [uid] : [],
      )
    ).rows,
  list: async (f, uid) => {
    const { sql, p } = where(f, uid);
    // paginação entra como parâmetro: sem interpolar valores na query
    const [cnt, rows] = await Promise.all([
      db.query(`select count(*)::int total ${COUNT_FROM} where ${sql}`, p),
      db.query(
        `select ${SELECT_COLUMNS} ${FROM} where ${sql} order by t.id desc limit $${p.length + 1} offset $${p.length + 2}`,
        [...p, f.pageSize, (f.page - 1) * f.pageSize],
      ),
    ]);
    return { total: cnt.rows[0].total, items: rows.rows };
  },
  async exportRows(f, uid) {
    const { sql, p } = where(f, uid);
    return (
      await db.query(
        `select ${SELECT_COLUMNS} ${FROM} where ${sql} order by t.id desc limit 10000`,
        p,
      )
    ).rows;
  },
  findById: async (id) =>
    (
      await db.query(
        `select t.descricao, t.prioridade_id as "prioridadeId", t.status_id as "statusId", t.responsavel_id as "responsavelId", t.solicitante_id as "solicitanteId",
          (select nome from areas where id=t.area_id) as area, t.relacionados, ${SELECT_COLUMNS} ${FROM} where t.id=$1`,
        [id],
      )
    ).rows[0],
  messages: async (id) =>
    (
      await db.query(
        'select m.texto, m.criado_em as "criadoEm", m.publico, u.nome from ticket_mensagens m join usuarios u on u.id=m.usuario_id where m.ticket_id=$1 order by m.id',
        [id],
      )
    ).rows,
  create: (b, uid) =>
    tx(db, async (c) => {
      const status = await statusId(c, 'aberto');
      const id = (
        await c.query(
          `insert into tickets(titulo,descricao,prioridade_id,status_id,empresa_id,area_id,sistema_id,categoria_id,solicitante_id,responsavel_id,previsao_solucao)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+interval '7 days') returning id`,
          [
            b.titulo,
            b.descricao,
            b.prioridadeId,
            status,
            b.empresaId,
            b.areaId,
            b.sistemaId,
            b.categoriaId,
            uid,
            b.responsavelId ?? null,
          ],
        )
      ).rows[0].id;
      if (b.comentario)
        await c.query(
          'insert into ticket_mensagens(ticket_id,usuario_id,texto,publico) values($1,$2,$3,$4)',
          [id, uid, b.comentario, b.publico ?? true],
        );
      return id;
    }),
  update: (id, b, comentario, publico, uid) =>
    tx(db, async (c) => {
      const set = ['alterado_em=now()'],
        p = [id];
      let statusParam = null;
      for (const [k, col] of Object.entries(UPD))
        if (k in b) {
          p.push(b[k] ?? null);
          set.push(`${col}=$${p.length}`);
          if (k === 'statusId') statusParam = p.length;
        }
      if (statusParam !== null)
        set.push(
          `resolvido_em=case when (select ativo from status where id=$${statusParam}) then null else now() end`,
        );
      const r = await c.query(
        `update tickets set ${set.join(',')} where id=$1`,
        p,
      );
      if (r.rowCount && comentario)
        await c.query(
          'insert into ticket_mensagens(ticket_id,usuario_id,texto,publico) values($1,$2,$3,$4)',
          [id, uid, comentario, publico ?? true],
        );
      return r.rowCount;
    }),
  remove: async (id) =>
    (await db.query('delete from tickets where id=$1', [id])).rowCount,
  assign: async (id, uid) => {
    const status = await statusId(db, 'em_andamento');
    return (
      await db.query(
        `update tickets
            set responsavel_id=$2,
                status_id=$3,
                resolvido_em=null,
                alterado_em=now()
          where id=$1
          returning id, titulo`,
        [id, uid, status],
      )
    ).rows[0];
  },
});
