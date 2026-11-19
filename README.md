# HelpDesk API (Fastify + PostgreSQL/Supabase)
Arquitetura modular em camadas: `modules/<x>/{index (rotas+schemas), controller, service, repository}`, plugins (db, auth) e injeção de dependência por fábrica.

1. Supabase → SQL Editor: cole e execute `database/schema.sql`.
2. `cp .env.example .env` e preencha `DATABASE_URL` (connection string do projeto Supabase, de preferência o Session pooler) e `JWT_SECRET`.
3. `npm install`
4. `npm run create-user -- "Seu Nome" voce@exemplo.com SuaSenha123 admin "Estagiário"`
5. `npm run dev` → http://localhost:3000/health  (API em /api/v1)

## Scripts
| Comando | O que faz |
| --- | --- |
| `npm run dev` | API em modo watch (Node `--watch`) |
| `npm run db:local` / `db:local:stop` | Sobe/encerra um PostgreSQL local embutido e aplica o schema |
| `npm run dev:reset` | Libera a porta 3000 de processos órfãos e sobe a API |
| `node scripts/dev-all.js` | Banco + API + frontend no mesmo terminal (`start-help360.bat` no Windows) |
| `npm run create-user` / `set-password` | Cria usuário / troca a senha pelo terminal |
| `npm run deploy:check` | Valida as variáveis e a conexão antes do deploy |
| `npm test` | Testes unitários (auth, permissões de tickets e CSV) |

## Testes

```powershell
npm test
```

Cobrem os serviços de autenticação e tickets com repositórios falsos (sem banco),
além do repositório de usuários (normalização de e-mail e parâmetros SQL).

## Docker

Banco + API (e frontend opcional) com PostgreSQL 17, healthchecks e schema
aplicado no primeiro boot: veja [docs/DOCKER.md](docs/DOCKER.md).

## Deploy

Passo a passo gratuito (Render + Supabase + Vercel + Resend): veja [DEPLOY.md](DEPLOY.md).
Configuração detalhada do Supabase (Session pooler, SSL, RLS e keep-alive):
veja [docs/SUPABASE.md](docs/SUPABASE.md).
