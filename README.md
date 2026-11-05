# HelpDesk API (Fastify + PostgreSQL/Supabase)
Arquitetura modular em camadas: `modules/<x>/{index (rotas+schemas), controller, service, repository}`, plugins (db, auth) e injeção de dependência por fábrica.

1. Supabase → SQL Editor: cole e execute `database/schema.sql`.
2. `cp .env.example .env` e preencha `DATABASE_URL` (connection string do projeto Supabase, de preferência o Session pooler) e `JWT_SECRET`.
3. `npm install`
4. `npm run create-user -- "Seu Nome" voce@exemplo.com SuaSenha123 admin "Estagiário"`
5. `npm run dev` → http://localhost:3000/health  (API em /api/v1)
