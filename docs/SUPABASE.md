# Supabase — configuração do banco do HelpDesk

O HelpDesk usa **PostgreSQL puro** no Supabase. Não usa Supabase Auth nem as
APIs PostgREST no frontend: apenas a conexão PostgreSQL da API.

## 1. Criar o projeto

1. <https://supabase.com> → **New project**.
2. Escolha região próxima da API (ex.: `South America (São Paulo)`).
3. Guarde a senha do banco; ela será usada na `DATABASE_URL`.
4. Espere o projeto ficar “Active”.

## 2. Aplicar o schema

1. Abra **SQL Editor**.
2. Cole o conteúdo de `database/schema.sql` e execute **uma vez**.
3. Confirme em **Table Editor** que existem as 11 tabelas:
   `usuarios`, `tickets`, `ticket_mensagens`, `password_resets`,
   `prioridades`, `status`, `empresas`, `areas`, `sistemas`, `categorias`,
   `classificacoes`.
4. Confirme em **Database → Tables** que o RLS está habilitado (o script ativa
   em todas as tabelas públicas).

> O script não é uma migração incremental. Em um banco já existente, não rode
> de novo sem revisar; ele usa `create table` sem `if not exists`.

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
DATABASE_URL=postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres
DB_SSL=true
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
| `DATABASE_URL` | Session pooler (5432) |
| `DB_SSL` | `true` |
| `JWT_SECRET` | gerado pelo Render (`generateValue: true`) |
| `APP_URL` | `https://seu-front.vercel.app` |
| `CORS_ORIGIN` | `https://seu-front.vercel.app` (sem barra no fim) |
| `TRUST_PROXY` | `true` |
| `RESEND_API_KEY` | chave do Resend |
| `MAIL_FROM` | `HelpDesk <no-reply@seudominio.com>` |

Valide com:

```powershell
npm run deploy:check
curl.exe https://SUA-API.onrender.com/health
```

## 5. Criar o primeiro admin no Supabase

Aponte temporariamente o `.env` local para o Supabase **ou** use o Shell do
Render (com as variáveis já configuradas):

```powershell
npm run create-user -- "Administrador" admin@seudominio.com SenhaForte123 admin "Administrador"
```

> Isso grava no banco de produção. Use senha forte e não versione o `.env`.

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
- A API conecta com o usuário `postgres`, que ignora RLS; por isso o backend
  continua funcionando.
- **Nunca** coloque `DATABASE_URL`, `service_role` ou a senha do banco no
  frontend. O frontend só fala com a API.
- A chave `anon` do Supabase não é usada por este projeto.
- Mantenha o RLS ligado: sem policies, a API pública do Supabase não lê nada.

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
# backup
$env:PGPASSWORD="sua-senha"
pg_dump "postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres" -f backup.sql

# restaurar
psql "postgresql://postgres.<REF>:<SENHA_ENCODED>@aws-0-<REGIAO>.pooler.supabase.com:5432/postgres" -f backup.sql
```

O plano free tem limites de armazenamento e não oferece PITR; faça backup antes
de mudanças de schema.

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
