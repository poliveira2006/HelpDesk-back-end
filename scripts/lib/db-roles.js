// Cria/atualiza a conta runtime da API com permissões explícitas por tabela.
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
const READ_ONLY_TABLES = [
  'prioridades',
  'status',
  'empresas',
  'areas',
  'sistemas',
  'categorias',
  'classificacoes',
];
const ACCESSIBLE_TABLES = [
  ...READ_ONLY_TABLES,
  'usuarios',
  'password_resets',
  'tickets',
  'ticket_mensagens',
];
const ID_SEQUENCES = [
  'password_resets_id_seq',
  'tickets_id_seq',
  'ticket_mensagens_id_seq',
];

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
  const policy = `helpdesk_runtime_${user}`.slice(0, 63);
  const policyIdent = (await quote(client, policy)).ident;
  const dbName = (await client.query('select current_database() as db')).rows[0]
    .db;
  const db = (await quote(client, dbName)).ident;

  const tables = (
    await client.query(
      "select tablename from pg_tables where schemaname='public'",
    )
  ).rows.map((r) => r.tablename);
  const missing = ACCESSIBLE_TABLES.filter((table) => !tables.includes(table));
  if (!tables.includes('schema_migrations'))
    missing.push('schema_migrations');
  if (missing.length)
    throw new Error(
      `Tabelas necessárias ausentes: ${missing.join(', ')}. Rode as migrações antes de configurar a role runtime.`,
    );

  const existe = await client.query(
    'select 1 from pg_roles where rolname=$1',
    [user],
  );

  await client.query('begin');
  try {
    const opcoes =
      'login nosuperuser nocreatedb nocreaterole noreplication nobypassrls';
    if (!existe.rowCount) {
      await client.query(`create role ${role} ${opcoes} password ${senha}`);
    } else {
      await client.query(`alter role ${role} ${opcoes} password ${senha}`);
    }

    const ownedObjects = await client.query(
      `select c.relname as name
         from pg_class c
         join pg_namespace n on n.oid=c.relnamespace
         join pg_roles owner on owner.oid=c.relowner
        where n.nspname='public' and owner.rolname=$1
        union all
       select nspname as name
         from pg_namespace
        where nspname='public' and nspowner=(select oid from pg_roles where rolname=$1)`,
      [user],
    );
    if (ownedObjects.rowCount)
      throw new Error(
        `A role runtime não pode ser dona de objetos public: ${ownedObjects.rows.map((r) => r.name).join(', ')}`,
      );

    // Reconcile old broad grants and defaults before granting the allowlist.
    await client.query(
      `revoke all on all tables in schema public from ${role}`,
    );
    await client.query(
      `revoke all on all sequences in schema public from ${role}`,
    );
    await client.query(
      `alter default privileges in schema public revoke all on tables from ${role}`,
    );
    await client.query(
      `alter default privileges in schema public revoke all on sequences from ${role}`,
    );
    await client.query(
      `revoke all on table public.schema_migrations from ${role}, public`,
    );

    const memberships = await client.query(
      `select granted.rolname
         from pg_auth_members membership
         join pg_roles granted on granted.oid=membership.roleid
         join pg_roles member on member.oid=membership.member
        where member.rolname=$1`,
      [user],
    );
    for (const membership of memberships.rows) {
      const grantedRole = (await quote(client, membership.rolname)).ident;
      await client.query(`revoke ${grantedRole} from ${role}`);
    }

    await client.query(`grant connect on database ${db} to ${role}`);
    await client.query(`grant usage on schema public to ${role}`);
    await client.query(`revoke create on schema public from ${role}`);
    await client.query('revoke create on schema public from public');

    for (const table of tables) {
      const ident = (await quote(client, table)).ident;
      await client.query(
        `alter table public.${ident} enable row level security`,
      );
      await client.query(
        `drop policy if exists ${policyIdent} on public.${ident}`,
      );
    }

    for (const table of ACCESSIBLE_TABLES) {
      const ident = (await quote(client, table)).ident;
      await client.query(
        `create policy ${policyIdent} on public.${ident} for all to ${role} using (true) with check (true)`,
      );
      await client.query(
        `grant select on table public.${ident} to ${role}`,
      );
    }

    await client.query(
      `grant update (senha_hash, token_version) on table public.usuarios to ${role}`,
    );
    await client.query(
      `grant insert, update on table public.password_resets to ${role}`,
    );
    await client.query(
      `grant insert, update, delete on table public.tickets to ${role}`,
    );
    await client.query(
      `grant insert on table public.ticket_mensagens to ${role}`,
    );

    for (const sequence of ID_SEQUENCES) {
      const ident = (await quote(client, sequence)).ident;
      await client.query(
        `grant usage, select on sequence public.${ident} to ${role}`,
      );
    }

    const effectivePrivileges = await client.query(
      `select
         has_schema_privilege($1, 'public', 'CREATE') as can_create_in_schema,
         has_table_privilege($1, 'public.schema_migrations', 'SELECT') as can_read_migrations,
         has_table_privilege($1, 'public.schema_migrations', 'INSERT') as can_insert_migrations,
         has_table_privilege($1, 'public.schema_migrations', 'UPDATE') as can_update_migrations,
         has_table_privilege($1, 'public.schema_migrations', 'DELETE') as can_delete_migrations,
         has_column_privilege($1, 'public.usuarios', 'perfil', 'UPDATE') as can_update_profile,
         has_column_privilege($1, 'public.usuarios', 'ativo', 'UPDATE') as can_update_active`,
      [user],
    );
    const readOnlyPrivileges = await client.query(
      `select t.table_name, p.privilege
         from unnest($2::text[]) as t(table_name)
         cross join unnest(array['INSERT', 'UPDATE', 'DELETE']) as p(privilege)
        where has_table_privilege(
          $1,
          format('public.%I', t.table_name),
          p.privilege
        )`,
      [user, READ_ONLY_TABLES],
    );
    const violations = Object.entries(effectivePrivileges.rows[0])
      .filter(([, allowed]) => allowed)
      .map(([privilege]) => privilege);
    violations.push(
      ...readOnlyPrivileges.rows.map(
        (r) => `${r.table_name}:${r.privilege}`,
      ),
    );
    if (violations.length)
      throw new Error(
        `A role runtime ainda possui privilégios proibidos: ${violations.join(', ')}. Verifique grants herdados de PUBLIC.`,
      );

    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }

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
  await client.query(
    `alter default privileges in schema public revoke all on tables from ${role}`,
  );
  await client.query(
    `alter default privileges in schema public revoke all on sequences from ${role}`,
  );
  await client.query(`drop owned by ${role}`);
  await client.query(`drop role if exists ${role}`);
}

module.exports = { setupRuntimeRole, dropRuntimeRole, validName };
