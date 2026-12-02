# Docker — HelpDesk (API + PostgreSQL + frontend opcional)

Arquivos criados:

| Arquivo | Função |
|---|---|
| `Dockerfile` | imagem da API (Node 22 Alpine, usuário sem privilégios, healthcheck) |
| `.dockerignore` | evita enviar `node_modules`, `.env`, `.pgdata` e testes ao build |
| `docker-compose.yml` | PostgreSQL 17 + API + pgAdmin opcional (profile `admin`) + frontend (profile `full`) |
| `database/pgadmin-servers.json` | registra automaticamente o banco no pgAdmin |
| `.env.docker.example` | modelo de variáveis para o Compose |
| `../helpDesk-frontend/Dockerfile` | build do Vite + Nginx |
| `../helpDesk-frontend/nginx.conf` | SPA estática, cache e `/health` |

> A configuração foi validada com `docker compose config`. Para iniciar os
> serviços e testar a conexão, o Docker Desktop precisa estar em execução.

## 1. Pré-requisitos

- Docker Engine 24+ ou Docker Desktop.
- Docker Compose v2 (`docker compose`, não `docker-compose`).
- Portas livres: `3000` (API), `5432` (banco), `5050` (pgAdmin), `8080` (frontend opcional).

## 2. Subir banco + API

No diretório do backend:

```powershell
Copy-Item .env.docker.example .env.docker
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
# cole o valor em JWT_SECRET dentro de .env.docker
notepad .env.docker

docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs -f api
```

## 3. Acessar o banco pelo pgAdmin 4

O pgAdmin é iniciado separadamente e fica acessível apenas na própria máquina:

```powershell
docker compose --env-file .env.docker --profile admin up -d pgadmin
```

Abra <http://localhost:5050> e entre com `PGADMIN_DEFAULT_EMAIL` e
`PGADMIN_DEFAULT_PASSWORD` do `.env.docker`. O servidor **HelpDesk PostgreSQL**
já estará cadastrado. Ao conectar pela primeira vez, informe a senha
`POSTGRES_PASSWORD` definida no mesmo arquivo e, se solicitado, escolha salvar
a senha.

O registro aponta para `db:5432` dentro da rede Docker. Se alterar
`POSTGRES_DB` ou `POSTGRES_USER`, atualize também
`database/pgadmin-servers.json`. A porta do pgAdmin e a do banco são vinculadas
somente a `127.0.0.1`, não ficando acessíveis por outros computadores.

### pgAdmin 4 instalado no Windows e banco local

Para inspecionar o banco iniciado por `npm run db:local`, não é necessário
iniciar o perfil `admin` do Docker. No pgAdmin, escolha **Register → Server** e
use na aba **Connection**:

| Campo | Valor |
|---|---|
| Host name/address | `127.0.0.1` |
| Port | `5432` |
| Maintenance database | `help360` |
| Username | `postgres` |
| Password | `postgres` |
| SSL mode | `Disable` |

Essas credenciais são apenas para desenvolvimento local.

Teste a API:

```powershell
curl.exe http://localhost:3000/health/live
curl.exe http://localhost:3000/health
```

Respostas esperadas:

```json
{"ok":true}
{"ok":true,"db":true}
```

`/health` executa `select 1` no banco. Se o banco estiver fora, ele responde
`503 {"ok":false,"db":false}`; `/health/live` continua respondendo `200`.

## 4. Criar o primeiro administrador

O schema é aplicado automaticamente **na primeira** inicialização do volume.
As migrações numeradas **não** rodam sozinhas no Compose; aplique-as
explicitamente sempre que houver uma nova:

```powershell
docker compose --env-file .env.docker exec api npm run db:migrate
```

Depois, crie o usuário (o perfil é obrigatório):

```powershell
docker compose --env-file .env.docker exec api `
  node scripts/create-user.js "Administrador" admin@exemplo.com SenhaForte123 admin "Administrador"
```

## 5. Frontend no Docker (opcional)

O frontend é outro repositório/pasta. O Compose usa `../helpDesk-frontend`
como contexto.

```powershell
docker compose --env-file .env.docker --profile full up -d --build
```

- Frontend: <http://localhost:8080>
- API: <http://localhost:3000>
- O `CORS_ORIGIN` do `.env.docker` precisa incluir `http://localhost:8080`.
- `VITE_API_URL` é gravada no bundle em tempo de build; se mudar, rode
  `docker compose ... build --no-cache web`.

Para publicar em produção, o mais comum é manter o frontend na Vercel e usar
Docker apenas para API/banco, ou colocar um proxy com TLS (Caddy, Traefik ou
Nginx) na frente dos containers.

## 6. Dados, backup e restauração

O volume `helpdesk_pgdata` guarda o banco. O `schema.sql` só roda quando o
volume está vazio.

```powershell
# backup
docker compose --env-file .env.docker exec db pg_dump -U postgres -d help360 > backup.sql

# restaurar (banco existente; cuidado com duplicatas)
Get-Content backup.sql | docker compose --env-file .env.docker exec -T db psql -U postgres -d help360

# apagar tudo (IRREVERSÍVEL)
docker compose --env-file .env.docker down -v
```

## 7. Atualizar após mudanças no código

```powershell
git pull
docker compose --env-file .env.docker up -d --build
```

## 8. Segurança em produção

- Troque `POSTGRES_PASSWORD`; não use a senha padrão.
- Em produção, não inicie o perfil `admin`; mantenha o pgAdmin fora da rede pública.
- Mantenha `TRUST_PROXY=false` se a API estiver exposta diretamente. Se houver
  Nginx/Caddy/Traefik na frente, use `TRUST_PROXY=1` (ou o IP/CIDR do proxy) para
  o rate limit usar o IP real sem confiar em qualquer hop.
- O Compose é um ambiente local e roda com `NODE_ENV=development` para permitir
  `DB_SSL=false`. A imagem de produção exige `NODE_ENV=production`, `DB_SSL=true`
  e `DB_SSL_CA` apontando para a CA do provedor (ou `system`). Nunca use
  `DB_SSL=false` em produção.
- Não versione `.env.docker` (já está no `.gitignore`).
- Em produção com TLS, termine o HTTPS no proxy reverso e encaminhe para a API.
- A conta runtime da API não deve ser dona do schema; rode migrações com a conta
  operacional (`MIGRATION_DATABASE_URL`).

## 9. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| API reinicia em loop | `JWT_SECRET` ausente/curto | defina 48+ bytes no `.env.docker` |
| `password authentication failed` | senha do Postgres mudou após o volume criado | `down -v` (perde dados) ou ajuste a senha no banco |
| `relation "tickets" does not exist` | schema não rodou | volume foi criado antes do mount; recrie o volume |
| `ECONNREFUSED db:5432` | banco ainda subindo | aguarde o healthcheck; veja `docker compose logs db` |
| Frontend chama `localhost:3000` errado | `VITE_API_URL` de build | rebuild do `web` com a URL correta |
| CORS bloqueado | origem não está em `CORS_ORIGIN` | inclua protocolo + host + porta, sem barra no fim |
