# HelpDesk API (Fastify + PostgreSQL/Supabase)
Arquitetura modular em camadas: `modules/<x>/{index (rotas+schemas), controller, service, repository}`, plugins (db, auth) e injeção de dependência por fábrica.

1. Para desenvolvimento local, copie `.env.example` para `.env` e inicie o PostgreSQL com `npm run db:local`. O arquivo aponta para `127.0.0.1:5432/help360`.
2. Para usar Supabase, execute `database/schema.sql` no SQL Editor e configure `DATABASE_URL` com a connection string do Session pooler e `DB_SSL=true`.
3. `npm install`
4. `npm run create-user -- "Seu Nome" voce@exemplo.com SuaSenha123 admin "Estagiário"`
5. `npm run dev` → http://localhost:3000/health  (API em /api/v1)

## Scripts disponíveis

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Executa a API em modo watch |
| `npm run db:local` | Inicia o PostgreSQL local embutido |
| `npm run db:local:stop` | Encerra o PostgreSQL local |
| `npm run seed:demo` | Insere ou atualiza dados fictícios |
| `npm run dev:reset` | Libera a porta 3000 e inicia a API |
| `node scripts/dev-all.js` | Inicializa banco, API e frontend |
| `npm run create-user -- "Nome" email senha perfil "Cargo"` | Cria um usuário |
| `npm run set-password -- email nova-senha` | Atualiza uma senha |
| `npm run deploy:check` | Valida configuração e conexão |
| `npm test` | Executa os testes unitários |

## Principais endpoints

O prefixo padrão é `/api/v1`.

| Método | Endpoint | Uso |
| --- | --- | --- |
| `POST` | `/auth/login` | Autenticar usuário |
| `GET` | `/auth/me` | Obter usuário autenticado |
| `POST` | `/auth/trocar-senha` | Trocar senha atual |
| `POST` | `/auth/forgot` | Solicitar recuperação de senha |
| `POST` | `/auth/reset` | Redefinir senha pelo token |
| `GET` | `/lookups` | Consultar opções dos formulários |
| `GET` | `/tickets/stats` | Estatísticas gerais |
| `GET` | `/tickets/stats/resolucoes` | Resoluções dos últimos meses |
| `GET` | `/tickets` | Listar chamados com filtros |
| `GET` | `/tickets/:id` | Consultar um chamado |
| `POST` | `/tickets` | Criar chamado |
| `PUT` | `/tickets/:id` | Atualizar ou comentar chamado |
| `DELETE` | `/tickets/:id` | Excluir chamado |
| `POST` | `/tickets/:id/trabalhar` | Assumir o chamado |
| `GET` | `/tickets/export` | Exportar chamados em CSV |

Exemplo com Bearer token:

```http
GET /api/v1/tickets HTTP/1.1
Host: localhost:3000
Authorization: Bearer <token-jwt>
```

## Segurança

- Senhas armazenadas como hash bcrypt.
- Tokens JWT assinados por `JWT_SECRET`.
- Sessões com validade de oito horas.
- Perfis validados no backend.
- Usuários comuns não podem consultar chamados que não sejam seus.
- Usuários comuns não podem alterar campos administrativos dos chamados.
- Entradas validadas pelo Fastify.
- Consultas SQL utilizam parâmetros para evitar interpolação direta.
- CORS, Helmet e limite de requisições habilitados.
- Recuperação de senha usa tokens aleatórios armazenados como hash.
- Tabelas são habilitadas com RLS no schema para uso com Supabase.

## Testes

Execute:

```powershell
npm test
```

A suíte cobre autenticação, permissões de chamados, geração de CSV e comportamentos
do repositório de usuários. Os testes isolam o banco por meio de repositórios falsos,
permitindo validar regras sem depender de uma conexão externa.

## Docker

Para iniciar banco e API com Docker:

```powershell
docker compose up -d --build
```

O Compose usa PostgreSQL 17 e aplica `database/schema.sql` quando o volume é criado pela
primeira vez. Para incluir o frontend no ambiente Docker:

```powershell
docker compose --profile full up -d --build
```

Mais informações estão em [docs/DOCKER.md](docs/DOCKER.md).

## Deploy

O projeto possui documentação para implantação em serviços como Render, Supabase e
Vercel. Consulte:

- [DEPLOY.md](DEPLOY.md)
- [docs/SUPABASE.md](docs/SUPABASE.md)
- [docs/DOCKER.md](docs/DOCKER.md)
