# HelpDesk API (Fastify + PostgreSQL)

API REST de um sistema de help desk: autenticação com JWT, chamados com prioridade,
status, responsável e comentários, além de estatísticas e exportação em CSV.

Arquitetura modular em camadas: `modules/<x>/{index (rotas+schemas), controller, service, repository}`,
plugins (`db`, `auth`) e injeção de dependência por fábrica.

## Requisitos

- [Node.js](https://nodejs.org/) **20 ou superior** (inclui o `npm`)
- [Git](https://git-scm.com/)
- Não é preciso instalar PostgreSQL: o projeto sobe um banco local embutido.
  Se preferir, também funciona com um PostgreSQL já instalado ou com Supabase.

Confira a versão do Node:

```powershell
node -v
```

## Início rápido

### 1. Clone o repositório e entre na pasta

```powershell
git clone https://github.com/poliveira2006/HelpDesk-back-end.git
cd HelpDesk-back-end
```

### 2. Instale as dependências

```powershell
npm install
```

### 3. Crie o arquivo de configuração

```powershell
Copy-Item .env.example .env
```

No Linux/macOS: `cp .env.example .env`.

O `.env.example` já vem pronto para o banco local (`127.0.0.1:5432/help360`,
`DB_SSL=false`). Só é necessário editar se você for usar outro banco.

### 4. Suba o banco de dados

Em um terminal, dentro da pasta do projeto:

```powershell
npm run db:local
```

Esse comando inicia um PostgreSQL local em `127.0.0.1:5432` com o banco `help360` e
aplica o `database/schema.sql` na primeira execução. Os dados ficam na pasta `.pgdata`
(não versionada). Deixe esse terminal aberto.

### 5. Suba a API

Em **outro terminal**, na mesma pasta:

```powershell
npm run dev
```

A API fica disponível em:

- `http://localhost:3000/health` — verifica a API **e** o banco
- `http://localhost:3000/api/v1/...` — rotas da aplicação

### 6. Crie o primeiro usuário administrador

Com o banco rodando, em qualquer terminal na pasta do projeto:

```powershell
npm run create-user -- "Seu Nome" voce@exemplo.com SuaSenha123 admin "Administrador"
```

- A senha precisa ter **8 caracteres ou mais**.
- O perfil é **obrigatório**: `admin`, `analista` ou `usuario`. Não há perfil
  padrão (evita criar administrador por omissão).
- O último parâmetro (cargo) é opcional.
- Em produção, configure `MIGRATION_DATABASE_URL` com a conta operacional para
  esse comando; não use a conexão runtime da API.

### 7. (Opcional) Carregue dados de demonstração

```powershell
npm run seed:demo
```

Cria usuários, chamados e mensagens fictícias. Pode rodar quantas vezes quiser, sem
duplicar registros. Os usuários de exemplo usam a senha **`Demo1234`**:

| E-mail | Perfil |
| --- | --- |
| `ana@exemplo.com` | analista |
| `bruno@exemplo.com` | analista |
| `carla@exemplo.com` | usuario |
| `diego@exemplo.com` | usuario |

Pronto: use `POST /api/v1/auth/login` para autenticar e receber o token JWT.

## Atalho: banco + API + frontend em um terminal

Existe um orquestrador que inicia tudo junto e encerra tudo com `Ctrl+C`:

```powershell
node scripts/dev-all.js
```

Por padrão ele espera o frontend na pasta **irmã** `../helpDesk-frontend` (com esse
nome de pasta, mesmo que o repositório se chame `HelpDesk-front-end`). Se as pastas
tiverem outros nomes ou caminhos, informe-os (primeiro o backend, depois o frontend):

```powershell
node scripts/dev-all.js "C:\caminho\HelpDesk-back-end" "C:\caminho\helpDesk-frontend"
```

No Windows também existe o `start-help360.bat`, mas ele contém caminhos fixos da
máquina original. Prefira `node scripts/dev-all.js` ou os passos do início rápido.

Se o banco já foi iniciado em outro terminal, defina `HELP360_DB_EXTERNAL=1` (e, se
necessário, `HELP360_DB_PORT`) antes de rodar o orquestrador.

## Variáveis de ambiente

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `NODE_ENV` | não | `development` (padrão) ou `production` |
| `PORT` | não | Porta da API (padrão `3000`) |
| `JWT_SECRET` | **sim** | Assinatura dos tokens; mínimo de 16 caracteres (32 em produção) |
| `DATABASE_URL` | **sim** | String de conexão da conta **runtime** (menor privilégio) |
| `DB_SSL` | não | `true` em produção; `false` só é aceito fora de produção |
| `DB_SSL_CA` | em produção | Arquivo PEM da CA do provedor, ou `system` para o trust store do SO |
| `DB_POOL_MAX` | não | Máximo de conexões do pool por instância (padrão `10`) |
| `DB_STATEMENT_TIMEOUT_MS` | não | Tempo máximo de uma query no banco (padrão `30000`) |
| `DB_CONNECT_TIMEOUT_MS` | não | Tempo máximo para abrir conexão (padrão `5000`) |
| `DB_CONNECT_RETRIES` | não | Tentativas de conexão na subida da API (padrão `5`) |
| `MIGRATION_DATABASE_URL` | não | Conta operacional para migrações e scripts administrativos; nunca usada pela API |
| `DB_APP_USER` / `DB_APP_PASSWORD` | não | Usados uma vez por `npm run db:setup-runtime-role` |
| `RATE_LIMIT_REDIS_URL` | com >1 instância | Store compartilhado do rate limit |
| `FORGOT_RATE_LIMIT_MAX` | não | Solicitações de recuperação por e-mail (padrão `3`) |
| `FORGOT_RATE_LIMIT_WINDOW` | não | Janela do limite por e-mail (padrão `1 hour`) |
| `CORS_ORIGIN` | não | Origens permitidas, separadas por vírgula |
| `APP_URL` | em produção | URL do frontend usada nos links de recuperação de senha |
| `TRUST_PROXY` | não | Nº de hops do proxy (ex.: `1`) ou IP/CIDR; `false` em local |
| `RESEND_API_KEY` | não | Envio de e-mail via Resend (recomendado em produção) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | não | Alternativa de envio por SMTP |
| `MAIL_FROM` | não | Remetente padrão dos e-mails |

Gere um `JWT_SECRET` forte com:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Para usar **Supabase** em vez do banco local, configure no `.env` as duas contas
(operacional para migrar, runtime para a API) e a CA do projeto:

```env
MIGRATION_DATABASE_URL=postgresql://postgres.SEU_REF:SUA_SENHA@aws-0-REGIAO.pooler.supabase.com:5432/postgres
DATABASE_URL=postgresql://helpdesk_app:SENHA_RUNTIME@aws-0-REGIAO.pooler.supabase.com:5432/postgres
DB_SSL=true
DB_SSL_CA=/caminho/para/supabase-ca.pem
```

Depois:

```powershell
npm run db:migrate
npm run db:setup-runtime-role   # requer DB_APP_USER e DB_APP_PASSWORD
```

O runner aplica `database/schema.sql` como baseline em banco novo e depois as
migrações numeradas. Os detalhes estão em
[database/migrations/README.md](database/migrations/README.md).

Detalhes em [docs/SUPABASE.md](docs/SUPABASE.md).

## Banco de dados local

| Ação | Comando |
| --- | --- |
| Iniciar e aplicar schema + migrações | `npm run db:local` |
| Encerrar | `npm run db:local:stop` |
| Aplicar migrações pendentes | `npm run db:migrate` |
| Recriar do zero | Pare o banco, apague `.pgdata` e rode `npm run db:local` de novo |

Se você já tem um PostgreSQL instalado, pule o `db:local`, ajuste o `DATABASE_URL`
(e `DB_SSL=false`) para a sua instância e aplique o schema:

```powershell
psql "postgresql://postgres:postgres@127.0.0.1:5432/help360" -f database/schema.sql
```

## Frontend (opcional)

Esta API é consumida por um frontend separado (React + Vite). Clone-o como pasta
irmã deste projeto, com o nome `helpDesk-frontend`:

```powershell
cd ..
git clone https://github.com/poliveira2006/HelpDesk-front-end.git helpDesk-frontend
cd helpDesk-frontend
npm install
```

Depois rode `node scripts/dev-all.js` na pasta do backend para subir banco, API e
frontend juntos, ou inicie o frontend com `npm run dev` no diretório dele.
Instruções detalhadas estão no README do
[HelpDesk-front-end](https://github.com/poliveira2006/HelpDesk-front-end).

## Scripts disponíveis

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API em modo watch |
| `npm start` | API em modo normal |
| `npm run db:local` | Inicia o PostgreSQL local embutido e aplica schema + migrações |
| `npm run db:local:stop` | Encerra o PostgreSQL local |
| `npm run db:migrate` | Aplica as migrações pendentes (conta operacional) |
| `npm run db:setup-runtime-role` | Cria/atualiza a conta runtime de menor privilégio |
| `npm run seed:demo` | Insere/atualiza dados fictícios (bloqueado em produção) |
| `npm run disable-demo-users` | Desativa as contas de demonstração conhecidas |
| `npm run dev:reset` | Libera a porta 3000 de processos órfãos e inicia a API |
| `node scripts/dev-all.js` | Banco + API + frontend em um terminal |
| `npm run create-user -- "Nome" email senha perfil "Cargo"` | Cria um usuário (perfil obrigatório) |
| `npm run set-password -- email nova-senha` | Atualiza uma senha e revoga sessões |
| `npm run deploy:check` | Valida configuração e conexão antes do deploy |
| `npm test` | Executa os testes unitários |
| `npm run test:integration` | Executa testes com PostgreSQL real (owner/token/reset/limites) |

## Principais endpoints

O prefixo padrão é `/api/v1`.

| Método | Endpoint | Uso |
| --- | --- | --- |
| `POST` | `/auth/login` | Autenticar usuário |
| `GET` | `/auth/me` | Obter usuário autenticado |
| `POST` | `/auth/logout` | Revogar imediatamente todos os tokens do usuário |
| `POST` | `/auth/trocar-senha` | Trocar senha atual |
| `POST` | `/auth/forgot` | Solicitar recuperação de senha |
| `POST` | `/auth/reset` | Redefinir senha pelo token |
| `GET` | `/lookups` | Consultar opções dos formulários |
| `GET` | `/tickets/stats` | Estatísticas gerais (próprias para usuários comuns) |
| `GET` | `/tickets/stats/resolucoes` | Resoluções dos últimos meses |
| `GET` | `/tickets` | Listar chamados com filtros |
| `GET` | `/tickets/:id` | Consultar um chamado |
| `POST` | `/tickets` | Criar chamado |
| `PUT` | `/tickets/:id` | Atualizar ou comentar chamado |
| `DELETE` | `/tickets/:id` | Excluir chamado |
| `POST` | `/tickets/:id/trabalhar` | Assumir o chamado |
| `GET` | `/tickets/export` | Exportar chamados em CSV |

Exemplo de login e uso do token:

```powershell
$login = Invoke-RestMethod -Method Post `
  -Uri http://localhost:3000/api/v1/auth/login `
  -ContentType "application/json" `
  -Body '{"email":"voce@exemplo.com","senha":"SuaSenha123"}'

Invoke-RestMethod -Uri http://localhost:3000/api/v1/tickets `
  -Headers @{ Authorization = "Bearer $($login.token)" }
```

## Segurança

- Senhas armazenadas como hash bcrypt.
- Tokens JWT assinados por `JWT_SECRET` com validade de oito horas.
- `POST /auth/logout` incrementa `token_version` e revoga todos os tokens do
  usuário imediatamente.
- `token_version` no JWT é conferida no banco a cada requisição autenticada:
  troca de senha, reset, desativação e mudança de perfil revogam os tokens
  imediatamente. O perfil usado na autorização é o do banco, não o da claim.
- Reset de senha consome o token de forma condicional na mesma transação que
  atualiza a senha; uso concorrente ou repetido falha.
- Perfis validados no backend; usuários comuns só consultam os próprios
  chamados e não alteram campos administrativos.
- Entradas validadas pelo Fastify e consultas SQL parametrizadas.
- CORS, Helmet e rate limit por IP e por usuário, incluindo exportação e
  estatísticas. O `/auth/forgot` também tem limite por destinatário (hash do
  e-mail normalizado), que não é contornado trocando de IP. Use Redis
  (`RATE_LIMIT_REDIS_URL`) com mais de uma instância.
- TLS do PostgreSQL sempre validado em produção (`DB_SSL_CA`).
- Conta runtime com grants explícitos por tabela, sem acesso a
  `schema_migrations`, sem DDL e separada da conta operacional.
- Novas tabelas não recebem grants runtime automaticamente; revise e rode
  `npm run db:setup-runtime-role` após a migração.
- Recuperação de senha usa tokens aleatórios armazenados como hash.
- Tabelas com RLS habilitado; a conta runtime recebe policies explícitas e a
  autorização fina continua no serviço.
- `seed:demo` recusa rodar com `NODE_ENV=production`.

Checklist operacional, backup/restauração, rotação de credenciais e rollback:
[docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testes

```powershell
npm test                 # unitários, sem banco
npm run test:integration # PostgreSQL real (embutido ou TEST_DATABASE_URL)
```

A suíte unitária cobre autenticação, permissões de chamados, geração de CSV e
repositórios. A de integração cobre TLS inválido, revogação de JWT, reset
concorrente, rate limit e privilégios da conta runtime. O CI executa as duas.

## Problemas comuns

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| `DATABASE_URL ausente` | `.env` não existe ou está vazio | Repita o passo 3 (`Copy-Item .env.example .env`) |
| `JWT_SECRET ausente ou curto demais` | Segredo não definido | Gere um segredo e coloque no `.env` |
| `Falha ao iniciar: EADDRINUSE` | Porta 3000 ocupada | `npm run dev:reset` ou encerre o processo antigo |
| `/health` responde `503 {"ok":false,"db":false}` | Banco parado ou `DATABASE_URL` errado | Rode `npm run db:local` e confira a URL |
| Banco local não sobe | Porta 5432 em uso por outro PostgreSQL | Use o PostgreSQL já instalado (ajuste `.env`) ou libere a porta |
| Dados locais corrompidos | `.pgdata` inconsistente | `npm run db:local:stop`, apague `.pgdata` e inicie de novo |
| E-mails não saem | Sem provedor configurado | Configure `RESEND_API_KEY` ou as variáveis `SMTP_*` |

## Deploy

Passo a passo gratuito com Render + Supabase + Vercel:

- [DEPLOY.md](DEPLOY.md)
- [docs/SUPABASE.md](docs/SUPABASE.md)
