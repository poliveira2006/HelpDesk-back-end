# Docker — HelpDesk (API + PostgreSQL + frontend opcional)

Arquivos criados:

| Arquivo | Função |
|---|---|
| `Dockerfile` | imagem da API (Node 22 Alpine, usuário sem privilégios, healthcheck) |
| `.dockerignore` | evita enviar `node_modules`, `.env`, `.pgdata` e testes ao build |
| `docker-compose.yml` | PostgreSQL 17 + API + frontend opcional (profile `full`) |
| `.env.docker.example` | modelo de variáveis para o Compose |
| `../helpDesk-frontend/Dockerfile` | build do Vite + Nginx |
| `../helpDesk-frontend/nginx.conf` | SPA estática, cache e `/health` |

> O Docker **não está instalado** nesta máquina no momento da criação destes
> arquivos. A validação feita aqui foi de código, testes e configuração; o
> `docker compose config/build` precisa ser executado em uma máquina com Docker.

## 1. Pré-requisitos

- Docker Engine 24+ ou Docker Desktop.
- Docker Compose v2 (`docker compose`, não `docker-compose`).
- Portas livres: `3000` (API), `5432` (banco), `8080` (frontend opcional).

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

Teste:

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

## 3. Criar o primeiro administrador

O schema é aplicado automaticamente **na primeira** inicialização do volume.
Depois, crie o usuário:

```powershell
docker compose --env-file .env.docker exec api `
  node scripts/create-user.js "Administrador" admin@exemplo.com SenhaForte123 admin "Administrador"
```

## 4. Frontend no Docker (opcional)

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

## 5. Dados, backup e restauração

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

## 6. Atualizar após mudanças no código

```powershell
git pull
docker compose --env-file .env.docker up -d --build
```

## 7. Segurança em produção

- Troque `POSTGRES_PASSWORD`; não use a senha padrão.
- **Não** publique a porta `5432` em produção. Remova o bloco `ports` do serviço
  `db` e deixe o banco acessível apenas na rede do Compose.
- Mantenha `TRUST_PROXY=false` se a API estiver exposta diretamente. Se houver
  Nginx/Caddy/Traefik na frente, use `TRUST_PROXY=true` para o rate limit usar o
  IP real.
- Use `DB_SSL=false` apenas no banco do próprio Compose. No Supabase, use `true`.
- Não versione `.env.docker` (já está no `.gitignore`).
- Em produção com TLS, termine o HTTPS no proxy reverso e encaminhe para a API.

## 8. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| API reinicia em loop | `JWT_SECRET` ausente/curto | defina 48+ bytes no `.env.docker` |
| `password authentication failed` | senha do Postgres mudou após o volume criado | `down -v` (perde dados) ou ajuste a senha no banco |
| `relation "tickets" does not exist` | schema não rodou | volume foi criado antes do mount; recrie o volume |
| `ECONNREFUSED db:5432` | banco ainda subindo | aguarde o healthcheck; veja `docker compose logs db` |
| Frontend chama `localhost:3000` errado | `VITE_API_URL` de build | rebuild do `web` com a URL correta |
| CORS bloqueado | origem não está em `CORS_ORIGIN` | inclua protocolo + host + porta, sem barra no fim |
