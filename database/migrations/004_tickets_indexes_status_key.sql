-- 004 — índices das consultas de tickets e chave estável de status
-- Objetivo: manter listagem, dashboard, detalhe, exportação e busca textual com
-- custo previsível conforme o volume cresce, além de remover a dependência da
-- ordem de inserção ou do nome dos status no código da aplicação.

-- Chave estável: a API usa 'aberto' e 'em_andamento'. O fallback 'status_<id>'
-- preserva status personalizados e evita colisão quando existem nomes repetidos.
alter table status add column if not exists chave text;

update status s
   set chave = v.chave
  from (values
    ('Aberto', 'aberto'),
    ('Em andamento', 'em_andamento'),
    ('Aguardando', 'aguardando'),
    ('Resolvido', 'resolvido'),
    ('Fechado', 'fechado')
  ) as v(nome, chave)
 where s.chave is null
   and s.id = (select id from status where nome = v.nome order by id limit 1);

update status set chave = 'status_' || id where chave is null;
alter table status alter column chave set not null;
create unique index if not exists status_chave_uniq on status(chave);

-- Índices usados por listagem, detalhe, dashboard, filtros de período e mensagens.
create index if not exists ticket_mensagens_ticket_idx
  on ticket_mensagens(ticket_id);

create index if not exists tickets_solicitante_idx
  on tickets(solicitante_id, id desc);

create index if not exists tickets_responsavel_idx
  on tickets(responsavel_id, id desc);

create index if not exists tickets_criado_em_idx
  on tickets(criado_em desc);

create index if not exists tickets_alterado_em_idx
  on tickets(alterado_em desc);

create index if not exists tickets_resolvido_em_idx
  on tickets(resolvido_em)
  where resolvido_em is not null;

create index if not exists tickets_previsao_solucao_idx
  on tickets(previsao_solucao)
  where previsao_solucao is not null;

-- Busca textual com ILIKE '%termo%'. A extensão é opcional: se a conta
-- operacional não puder habilitá-la, os índices GIN são ignorados e a busca
-- continua funcionando (apenas sem a otimização).
do $$
begin
  begin
    create extension if not exists pg_trgm;
  exception
    when others then
      raise notice 'pg_trgm indisponível; busca textual seguirá sem índice GIN';
  end;

  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute 'create index if not exists tickets_titulo_trgm_idx on tickets using gin (titulo gin_trgm_ops)';
    execute 'create index if not exists tickets_descricao_trgm_idx on tickets using gin (descricao gin_trgm_ops)';
    execute 'create index if not exists ticket_mensagens_texto_trgm_idx on ticket_mensagens using gin (texto gin_trgm_ops)';
  end if;
end $$;
