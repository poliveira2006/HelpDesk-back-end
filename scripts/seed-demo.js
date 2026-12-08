// Uso: npm run seed:demo
// Insere usuários fictícios, chamados de exemplo e mensagens.
// Pode ser executado várias vezes sem duplicar os registros.
require('dotenv').config();

// Nunca execute o seed em produção: ele instala credenciais conhecidas.
// Não existe flag de exceção para isso.
if (process.env.NODE_ENV === 'production') {
  console.error(
    'seed:demo bloqueado: NODE_ENV=production instala contas com senha conhecida.',
  );
  process.exit(1);
}

const bcrypt = require('bcryptjs');
const connect = require('./lib/pg-client');

const demoUsers = [
  ['Ana Souza', 'Analista de Suporte', 'ana@exemplo.com', 'analista'],
  ['Bruno Lima', 'Analista de Sistemas', 'bruno@exemplo.com', 'analista'],
  ['Carla Mendes', 'Assistente Financeiro', 'carla@exemplo.com', 'usuario'],
  ['Diego Santos', 'Analista de RH', 'diego@exemplo.com', 'usuario'],
];

const demoTickets = [
  {
    titulo: 'Erro ao emitir nota fiscal no ERP',
    descricao: 'Ao concluir a emissão da nota fiscal, o sistema apresenta a mensagem "Erro de comunicação com o servidor".',
    prioridade: 'Crítica',
    status: 'Em andamento',
    empresa: 'Matriz',
    area: 'Financeiro',
    sistema: 'ERP',
    categoria: 'Erro',
    classificacao: 'Incidente',
    solicitante: 'carla@exemplo.com',
    responsavel: 'ana@exemplo.com',
    diasAtras: 1,
    previsaoDias: 1,
    resolvido: false,
  },
  {
    titulo: 'Solicitação de acesso à pasta do RH',
    descricao: 'Solicito acesso de leitura à pasta compartilhada de documentos internos do departamento de RH.',
    prioridade: 'Média',
    status: 'Aguardando',
    empresa: 'Matriz',
    area: 'RH',
    sistema: 'Intranet',
    categoria: 'Dúvida',
    classificacao: 'Requisição',
    solicitante: 'diego@exemplo.com',
    responsavel: 'bruno@exemplo.com',
    diasAtras: 3,
    previsaoDias: 3,
    resolvido: false,
  },
  {
    titulo: 'Senha corporativa bloqueada',
    descricao: 'Minha senha foi bloqueada após tentativas incorretas e não consigo acessar os sistemas da empresa.',
    prioridade: 'Alta',
    status: 'Resolvido',
    empresa: 'Filial',
    area: 'TI',
    sistema: 'Intranet',
    categoria: 'Erro',
    classificacao: 'Incidente',
    solicitante: 'carla@exemplo.com',
    responsavel: 'ana@exemplo.com',
    diasAtras: 5,
    previsaoDias: 0,
    resolvido: true,
  },
  {
    titulo: 'Melhoria no relatório de vendas',
    descricao: 'Gostaria de incluir filtros por região e representante no relatório mensal de vendas.',
    prioridade: 'Baixa - Questões que não afetam significativamente o desempenho do sistema ou o andamento do trabalho.',
    status: 'Aberto',
    empresa: 'Matriz',
    area: 'Financeiro',
    sistema: 'ERP',
    categoria: 'Melhoria',
    classificacao: 'Requisição',
    solicitante: 'diego@exemplo.com',
    responsavel: null,
    diasAtras: 7,
    previsaoDias: 10,
    resolvido: false,
  },
  {
    titulo: 'Impressora do setor não está funcionando',
    descricao: 'A impressora do setor apresenta papel preso e não responde aos comandos de impressão.',
    prioridade: 'Média',
    status: 'Fechado',
    empresa: 'Filial',
    area: 'TI',
    sistema: 'Intranet',
    categoria: 'Erro',
    classificacao: 'Incidente',
    solicitante: 'diego@exemplo.com',
    responsavel: 'bruno@exemplo.com',
    diasAtras: 10,
    previsaoDias: 0,
    resolvido: true,
  },
  {
    titulo: 'Como cadastrar novo fornecedor?',
    descricao: 'Precisamos cadastrar um novo fornecedor no ERP. Solicito orientação sobre os dados e documentos necessários.',
    prioridade: 'Baixa - Questões que não afetam significativamente o desempenho do sistema ou o andamento do trabalho.',
    status: 'Resolvido',
    empresa: 'Matriz',
    area: 'Financeiro',
    sistema: 'ERP',
    categoria: 'Dúvida',
    classificacao: 'Requisição',
    solicitante: 'carla@exemplo.com',
    responsavel: 'bruno@exemplo.com',
    diasAtras: 12,
    previsaoDias: 0,
    resolvido: true,
  },
  {
    titulo: 'Sistema lento durante o fechamento',
    descricao: 'O ERP fica lento entre 17h e 18h, quando várias áreas finalizam as atividades do dia.',
    prioridade: 'Alta',
    status: 'Em andamento',
    empresa: 'Matriz',
    area: 'TI',
    sistema: 'ERP',
    categoria: 'Erro',
    classificacao: 'Incidente',
    solicitante: 'diego@exemplo.com',
    responsavel: 'bruno@exemplo.com',
    diasAtras: 15,
    previsaoDias: 2,
    resolvido: false,
  },
  {
    titulo: 'Acesso ao relatório de folha de pagamento',
    descricao: 'Não estou conseguindo visualizar o relatório mensal de folha no módulo de RH.',
    prioridade: 'Média',
    status: 'Aberto',
    empresa: 'Filial',
    area: 'RH',
    sistema: 'ERP',
    categoria: 'Erro',
    classificacao: 'Incidente',
    solicitante: 'diego@exemplo.com',
    responsavel: 'ana@exemplo.com',
    diasAtras: 2,
    previsaoDias: 4,
    resolvido: false,
  },
];

(async () => {
  // O seed grava usuários e mensagens, então precisa da conta operacional. A
  // conta runtime da API não tem INSERT/UPDATE em usuarios nem DELETE em
  // ticket_mensagens (menor privilégio).
  const c = await connect({
    connectionString:
      process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  });
  try {
    await c.query('begin');
    const passwordHash = await bcrypt.hash('Demo1234', 12);

    for (const [nome, cargo, email, perfil] of demoUsers) {
      await c.query(
        `insert into usuarios(nome,cargo,email,senha_hash,perfil)
         values($1,$2,$3,$4,$5)
         on conflict(email) do update set nome=excluded.nome,cargo=excluded.cargo,perfil=excluded.perfil,ativo=true`,
        [nome, cargo, email, passwordHash, perfil],
      );
    }

    for (const demo of demoTickets) {
      const result = await c.query(
        `insert into tickets(
           titulo,descricao,prioridade_id,status_id,empresa_id,area_id,
           sistema_id,categoria_id,classificacao_id,solicitante_id,responsavel_id,
           criado_em,alterado_em,previsao_solucao,resolvido_em,relacionados
         )
         select $1,$2,
                (select id from prioridades where nome=$3),
                (select id from status where nome=$4),
                (select id from empresas where nome=$5),
                (select id from areas where nome=$6),
                (select id from sistemas where nome=$7),
                (select id from categorias where nome=$8),
                (select id from classificacoes where nome=$9),
                (select id from usuarios where email=$10),
                (select id from usuarios where email=$11),
                now()-($12::int * interval '1 day'),
                now()-(($12::int / 2) * interval '1 day'),
                case when $13::int > 0 then now()+($13::int * interval '1 day') end,
                case when $14 then now()-($12::int / 3 * interval '1 day') end,
                'Chamado fictício para demonstração'
         where not exists (select 1 from tickets where titulo=$1)
         returning id`,
        [
          demo.titulo, demo.descricao, demo.prioridade, demo.status,
          demo.empresa, demo.area, demo.sistema, demo.categoria,
          demo.classificacao, demo.solicitante, demo.responsavel,
          demo.diasAtras, demo.previsaoDias, demo.resolvido,
        ],
      );

      let ticketId = result.rows[0]?.id;
      if (!ticketId) {
        ticketId = (await c.query('select id from tickets where titulo=$1', [demo.titulo])).rows[0].id;
        await c.query(
          `update tickets set
             descricao=$2, prioridade_id=(select id from prioridades where nome=$3),
             status_id=(select id from status where nome=$4),
             empresa_id=(select id from empresas where nome=$5),
             area_id=(select id from areas where nome=$6),
             sistema_id=(select id from sistemas where nome=$7),
             categoria_id=(select id from categorias where nome=$8),
             classificacao_id=(select id from classificacoes where nome=$9),
             solicitante_id=(select id from usuarios where email=$10),
             responsavel_id=(select id from usuarios where email=$11),
             previsao_solucao=case when $12::int > 0 then now()+($12::int * interval '1 day') end,
             resolvido_em=case when $13 then now()-($14::int / 3 * interval '1 day') end,
             relacionados='Chamado fictício para demonstração',
             alterado_em=now()
           where id=$1`,
          [
            ticketId, demo.descricao, demo.prioridade, demo.status,
            demo.empresa, demo.area, demo.sistema, demo.categoria,
            demo.classificacao, demo.solicitante, demo.responsavel,
            demo.previsaoDias, demo.resolvido, demo.diasAtras,
          ],
        );
      }

      await c.query('delete from ticket_mensagens where ticket_id=$1', [ticketId]);
      await c.query(
        `insert into ticket_mensagens(ticket_id,usuario_id,texto,publico,criado_em)
         values
           ($1,(select id from usuarios where email=$2),'Recebi o chamado e estou verificando o ocorrido.',true,now()-interval '1 day'),
           ($1,(select id from usuarios where email=$3),'Incluí essa informação no registro para acompanhamento da equipe.',true,now()-interval '12 hours')`,
        [ticketId, demo.responsavel ?? demo.solicitante, demo.solicitante],
      );
    }

    await c.query('commit');
    const counts = await c.query(
      `select
         (select count(*)::int from tickets where relacionados=$1) as chamados,
         (select count(*)::int
            from ticket_mensagens m
            join tickets t on t.id=m.ticket_id
            where t.relacionados=$1) as mensagens`,
      ['Chamado fictício para demonstração'],
    );
    console.log(
      `${counts.rows[0].chamados} chamados e ${counts.rows[0].mensagens} mensagens de demonstração presentes.`,
    );
  } catch (error) {
    await c.query('rollback');
    throw error;
  } finally {
    await c.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
