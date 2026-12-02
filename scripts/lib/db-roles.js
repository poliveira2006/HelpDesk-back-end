// Cria/atualiza a conta runtime da API com o mínimo necessário: DML nas
// tabelas e uso das sequences. Ela não pode criar tabelas, alterar o schema,
// criar papéis ou ignorar RLS.
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

function validName(name) {
  if (!IDENT.test(String(name || '')))
    throw new Error(
      'Nome de usuário inválido: use letras minúsculas, números e _ (até 63 caracteres)',
    );
  return name;
}

async function quote(client, value) {
  const { rows } = await client.query(
    'select quote_ident($1) as ident, quote_literal($2) as literal',
    [value, value],
  );
  return rows[0];
}

async function setupRuntimeRole(client, { user, password }) {
  validName(user);
  if (!password || password.length < 16)
    throw new Error('DB_APP_PASSWORD deve ter ao menos 16 caracteres');

  const role = (await quote(client, user)).ident;
  const senha = (await quote(client, password)).literal;
  const dbName = (await client.query('select current_database() as db')).rows[0]
    .db;
  const db = (await quote(client, dbName)).ident;

  const existe = await client.query(
    'select 1 from pg_roles where rolname=$1',
    [user],
  );

  const opcoes =
    'login nosuperuser nocreatedb nocreaterole noreplication nobypassrls';
  if (!existe.rowCount) {
    await client.query(`create role ${role} ${opcoes} password ${senha}`);
  } else {
    await client.query(`alter role ${role} ${opcoes} password ${senha}`);
  }

  await client.query(`grant connect on database ${db} to ${role}`);
  await client.query(`grant usage on schema public to ${role}`);
  await client.query(
    `grant select, insert, update, delete on all tables in schema public to ${role}`,
  );
  await client.query(
    `grant usage, select on all sequences in schema public to ${role}`,
  );
  await client.query(
    `alter default privileges in schema public grant select, insert, update, delete on tables to ${role}`,
  );
  await client.query(
    `alter default privileges in schema public grant usage, select on sequences to ${role}`,
  );
  // Reforça o menor privilégio: a conta runtime não pode criar objetos.
  await client.query(`revoke create on schema public from ${role}`);
  await client.query('revoke create on schema public from public');

  // As tabelas têm RLS ligado para proteger a API pública do Supabase. A conta
  // runtime recebe uma policy explícita de acesso total: a autorização fina
  // continua no serviço. Sem isso, o RLS bloquearia a própria API.
  const policy = `helpdesk_runtime_${user}`.slice(0, 63);
  const policyLit = (await quote(client, policy)).literal;
  await client.query(`
    do $$
    declare t text;
    begin
      for t in select tablename from pg_tables where schemaname='public' loop
        -- Garante RLS também em tabelas criadas por migrações novas.
        execute format('alter table public.%I enable row level security', t);
        if not exists (
          select 1 from pg_policies
           where schemaname='public' and tablename=t and policyname=${policyLit}
        ) then
          execute format(
            'create policy %I on public.%I for all to "${user}" using (true) with check (true)',
            ${policyLit}, t
          );
        end if;
      end loop;
    end $$;
  `);

  return { user, database: dbName, policy };
}

async function dropRuntimeRole(client, user) {
  validName(user);
  const role = (await quote(client, user)).ident;
  const policy = `helpdesk_runtime_${user}`.slice(0, 63);
  const policyLit = (await quote(client, policy)).literal;

  await client.query(`
    do $$
    declare t text;
    begin
      for t in select tablename from pg_tables where schemaname='public' loop
        execute format('drop policy if exists %I on public.%I', ${policyLit}, t);
      end loop;
    end $$;
  `);
  await client.query(`drop owned by ${role}`);
  await client.query(`drop role if exists ${role}`);
}

module.exports = { setupRuntimeRole, dropRuntimeRole, validName };
