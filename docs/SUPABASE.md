# Supabase — configuração do banco do HelpDesk

O HelpDesk usa **PostgreSQL puro** no Supabase. Não usa Supabase Auth nem as
APIs PostgREST no frontend: apenas a conexão PostgreSQL da API.

## 1. Criar o projeto

1. <https://supabase.com> → **New project**.
2. Escolha região próxima da API (ex.: `South America (São Paulo)`).
3. Guarde a senha do banco; ela será usada na `DATABASE_URL`.
4. Espere o projeto ficar “Active”.

## 2. Aplicar schema e migrações

1. Abra **SQL Editor** (opcional em banco novo) e execute `database/schema.sql`
   **uma vez**; ou deixe o runner aplicar o baseline.
2. Com a conta operacional no `.env`:

   ```powershell
   $env:MIGRATION_DATABASE_URL="postgresql://postgres.<REF>:<SENHA>@...:5432/postgres"
   $env:DB_SSL="true"
   $env:DB_SSL_CA="C:\certs\supabase-ca.pem"
   npm run db:migrate
   ```

3. Confirme em **Table Editor** que existem as 11 tabelas da aplicação:
   `usuarios`, `tickets`, `ticket_mensagens`, `password_resets`,
   `prioridades`, `status`, `empresas`, `areas`, `sistemas`, `categorias`,
   `classificacoes` — além de `schema_migrations`, usada pelo runner.
4. Confirme em **Database → Tables** que o RLS está habilitado em todas,
   inclusive `schema_migrations`; o baseline e o runner ativam RLS.
5. Crie a conta runtime com `npm run db:setup-runtime-role` (veja a seção 7).

> Em banco existente, use apenas `npm run db:migrate`; ele registra o baseline e
> aplica as migrações pendentes. Não rode `schema.sql` de novo.

## 3. Connection string correta

Em **Project Settings → Database → Connection string**, use a aba
**Session pooler** (porta **5432**):

```text
postgresql://postgres.<PROJECT_REF>:<SENHA_URL_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres
```

Por quê:

- A API é um processo longo com pool persistente → **Session pooler (5432)**.
- A porta **6543** é transaction pooler, indicada para serverless; pode quebrar
  recursos de sessão e prepared statements.
- A conexão direta `db.<ref>.supabase.co` pode ser IPv6-only no plano free; o
  pooler evita esse problema.

### Senha com caracteres especiais

A senha precisa ser codificada para URL. Exemplo em Node:

```powershell
node -e "console.log(encodeURIComponent('sua senha com @ e :'))"
```

Use o resultado no lugar de `<SENHA_URL_ENCODED>`. Se a senha tiver `@`, `:`,
`/`, `?`, `#` ou `%`, não cole crua.

## 4. Variáveis de ambiente

### Local (`.env`)

```dotenv
# Conta operacional: migrações, setup-runtime-role e scripts administrativos
MIGRATION_DATABASE_URL=postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres
# Conta runtime: usada pela API
DATABASE_URL=postgresql://helpdesk_app:<SENHA_RUNTIME>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres
DB_SSL=true
DB_SSL_CA=C:\certs\supabase-ca.pem
JWT_SECRET=<48+ bytes>
APP_URL=http://localhost:5173
CORS_ORIGIN=http://localhost:5173
TRUST_PROXY=false
RESEND_API_KEY=
MAIL_FROM="HelpDesk <onboarding@resend.dev>"
```

### Render (produção)

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Session pooler (5432) com a conta runtime |
| `DB_SSL` | `true` |
| `DB_SSL_CA` | arquivo da CA do Supabase disponível no Render (ou `system`) |
| `RATE_LIMIT_REDIS_URL` | Redis compartilhado se houver mais de uma instância |
| `JWT_SECRET` | gerado pelo Render (`generateValue: true`) |
| `APP_URL` | `https://seu-front.vercel.app` |
| `CORS_ORIGIN` | `https://seu-front.vercel.app` (sem barra no fim) |
| `TRUST_PROXY` | `1` |
| `RESEND_API_KEY` | chave do Resend |
| `MAIL_FROM` | `HelpDesk <no-reply@seudominio.com>` |

Valide com:

```powershell
npm run deploy:check
curl.exe https://SUA-API.onrender.com/health
```

## 5. Criar o primeiro admin no Supabase

Use a conta operacional em `MIGRATION_DATABASE_URL`. O script de criação de
usuários prefere essa variável; `DATABASE_URL` permanece reservada para a role
runtime usada pela API.

```powershell
$env:MIGRATION_DATABASE_URL="postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres"
npm run create-user -- "Administrador" admin@seudominio.com SenhaForte123 admin "Administrador"
```

> Isso grava no banco de produção. Use senha forte, execute em uma máquina
> operacional confiável e não versione nem registre a URL de conexão.

## 6. Keep-alive e pausa do plano free

O Supabase free pausa após ~7 dias sem atividade. A rota `/health` agora executa
`select 1`; portanto o workflow `.github/workflows/keepalive.yml`, que já pinga
`/health` a cada 10 minutos, também mantém o banco ativo.

1. GitHub → **Settings → Secrets and variables → Actions → Variables**.
2. Crie `API_URL = https://seu-servico.onrender.com` (sem barra no fim).
3. Rode o workflow manualmente uma vez para testar.

Observação: o Render free dorme após 15 min. O ping de 10 min reduz o cold
start, mas não garante disponibilidade 24/7.

## 7. RLS e segurança

- O schema habilita RLS em todas as tabelas públicas.
- A conta runtime recebe permissões explícitas somente nas tabelas usadas pela
  API: leitura nos catálogos; leitura e atualização apenas de `senha_hash` e
  `token_version` em `usuarios`; e os privilégios necessários em
  `password_resets`, `tickets` e `ticket_mensagens`.
- `schema_migrations` não recebe grants nem policy para a role runtime. A conta
  operacional é a única que aplica migrações e acessa esse histórico.
- Policies `helpdesk_runtime_*` são criadas somente nas tabelas permitidas. A
  autorização por usuário e perfil continua nos serviços da API; essas policies
  não substituem as regras de negócio.
- Sem policies, a API pública do Supabase (chave `anon`) não lê nada. RLS é
  defesa adicional, não substituto da autorização da API.
- A API **não** usa a conta `postgres` em produção nem a chave `service_role`.
- **Nunca** coloque `DATABASE_URL`, `service_role` ou a senha do banco no
  frontend. O frontend só fala com a API.
- A conta runtime não pode criar tabelas, alterar o schema, criar papéis ou
  ignorar RLS.
- Não há grants padrão para objetos futuros: uma tabela ou sequence nova fica
  sem acesso runtime até ser revisada e incluída explicitamente no provisionador.
  Depois de uma migração aprovada, rode `npm run db:setup-runtime-role` com a
  conta operacional para reconciliar os grants.
- `create-user`, `set-password` e `disable-demo-users` preferem
  `MIGRATION_DATABASE_URL`; use a conta operacional para essas tarefas. Não
  configure essa variável no processo da API.

## 8. E-mail de recuperação

O fluxo de “Esqueci minha senha” é próprio do HelpDesk (`password_resets`), não
usa Supabase Auth.

- No Render free, SMTP de saída é bloqueado; use **Resend via HTTPS**.
- Configure `RESEND_API_KEY` e `MAIL_FROM`.
- Sem domínio verificado, o Resend só entrega para o e-mail dono da conta.
- O link usa `APP_URL`; se ele estiver errado, o e-mail aponta para o lugar
  errado.

## 9. Backup e restauração

```powershell
# backup (conta operacional; não versione o arquivo gerado)
$env:PGPASSWORD="sua-senha"
pg_dump "postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres" -f backup.sql

# restaurar em um banco de TESTE primeiro
psql "postgresql://postgres.<REF_TESTE>:<SENHA>@.../postgres" -f backup.sql
```

Confira a restauração com `select count(*)` nas tabelas principais e um login de
teste. O plano free não oferece PITR; faça backup antes de mudanças de schema.
Checklist completo em [OPERATIONS.md](OPERATIONS.md).

> Dumps gerados antes da migração `004` (como o de `2026-12-02`) não contêm
> `schema_migrations` nem `status.chave`. Depois de restaurar, rode
> `npm run db:migrate` no banco de teste **antes** de subir a API atual.

Teste de restauração realizado em **2026-12-09** em PostgreSQL local (banco
descartável): backup de `2026-12-02` restaurado com `psql`, migrações `001`–`004`
aplicadas, contagens e integridade conferidas e API validada de ponta a ponta
(login, chamados, estatísticas, exportação e logout) com a conta runtime.
Resultado: **aprovado**. Detalhes e ajustes em
[OPERATIONS.md §2](OPERATIONS.md#registro-de-teste-de-restauração--2026-12-09).

## 10. Problemas comuns

| Erro | Causa provável | Solução |
|---|---|---|
| `password authentication failed` | senha crua com `@`/`:` ou senha errada | use `encodeURIComponent` e confira a senha |
| `Tenant or user not found` | região/ref errados no host ou usuário sem `.<REF>` | copie novamente a string do Session pooler |
| `ECONNREFUSED` / timeout | rede bloqueando 5432 ou conexão direta IPv6 | use Session pooler; libere saída 5432 |
| `relation "tickets" does not exist` | schema não aplicado | rode `database/schema.sql` no SQL Editor |
| `prepared statement already exists` | transaction pooler (6543) | troque para Session pooler (5432) |
| API saudável mas banco pausado | projeto free inativo | abra o painel do Supabase; o `/health` ajuda a manter ativo |
| CORS bloqueado | origem diferente de `CORS_ORIGIN` | inclua a URL exata do frontend, sem barra no fim |
