# Operação — HelpDesk API

Checklist para migrações, backup/restauração, alertas, rollback e recuperação de
credenciais. Nenhum valor sensível deve ser colado em chamados, logs ou no
repositório.

## 1. Migrações

- Arquivos: `database/migrations/NNN_descricao.sql`, aplicados em ordem.
- Controle: tabela `schema_migrations`.
- Conta: use a **operacional** (`MIGRATION_DATABASE_URL`), nunca a runtime da API.
- Banco novo: o runner aplica `database/schema.sql` como baseline.
- Banco existente: registra o baseline e aplica só as migrações pendentes.

```powershell
$env:MIGRATION_DATABASE_URL="postgresql://operador:...@host:5432/banco"
$env:DB_SSL="true"
$env:DB_SSL_CA="C:\certs\provider-ca.pem"
npm run db:migrate
```

Procedimento:

1. Faça backup antes de qualquer migração.
2. Rode em ambiente de teste e valide login, chamados, dashboard e exportação.
3. Aplique em produção.
4. Confira `select version, applied_at from schema_migrations order by version;`.
5. Se uma migração falhar, ela foi revertida pela transação; corrija e rode de
   novo. Não edite uma migração já aplicada.

## 2. Backup e restauração

### Backup

```powershell
$env:PGPASSWORD="senha-da-conta-operacional"
pg_dump "postgresql://operador@host:5432/banco" -Fc -f "backup-$(Get-Date -Format yyyyMMdd-HHmm).dump"
```

- Guarde fora do repositório e com acesso restrito.
- O `.gitignore` já ignora `database/help360_backup_*.sql`, mas isso não protege
  backups copiados para outras pastas.

### Restauração em ambiente de teste

```powershell
createdb -h host-teste -U postgres helpdesk_restore
pg_restore -h host-teste -U postgres -d helpdesk_restore --clean --if-exists backup.dump
```

Verificação mínima:

```sql
select count(*) from usuarios;
select count(*) from tickets;
select count(*) from ticket_mensagens;
select version from schema_migrations order by version;
```

> Dumps antigos (inclusive o de `2026-12-02`) não trazem `schema_migrations` nem
> a coluna `status.chave`. Antes de subir a API atual, rode `npm run db:migrate`
> no banco restaurado para registrar o baseline e aplicar `001`–`004`. Sem isso,
> a API atual falha ao consultar `status.chave`.

Depois suba uma API de teste apontando para `helpdesk_restore`, faça login com um
usuário de teste e abra um chamado. A equipe só considera o backup válido depois
desse teste.

### Registro de teste de restauração — 2026-12-09

Teste executado em banco **não produtivo**, sem tocar no banco `help360` nem em
produção. Resultado: **aprovado**.

| Item | Detalhe |
|---|---|
| Backup | `database/help360_backup_5433_2026-12-02.sql` (dump plain, PostgreSQL 18.6) |
| Ambiente | PostgreSQL 18.6 local em `127.0.0.1:5433`, banco descartável `help360_restore_20261209` |
| Restauração | `psql -v ON_ERROR_STOP=1 -f <dump>`, sem erros; encoding `UTF8` |
| Migrações | `npm run db:migrate` aplicou `000_baseline` + `001`–`004` |
| Conta da API | runtime de menor privilégio `helpdesk_restore_app` (criada via `setupRuntimeRole`) |

Contagens conferidas antes da verificação funcional (backup → restaurado):

| Tabela | Contagem |
|---|---|
| `usuarios` | 5 |
| `tickets` | 12 |
| `ticket_mensagens` | 20 |
| `status` | 5 |
| `password_resets` | 0 (bloco `COPY` vazio no dump) |

Integridade referencial: `0` tickets sem solicitante, `0` tickets sem status e
`0` mensagens sem ticket. `status.chave` criada pela migração `004`:
`aberto`, `em_andamento`, `aguardando`, `resolvido`, `fechado`.

Verificação funcional da API restaurada (subindo `src/server.js` com
`DATABASE_URL` da conta runtime):

| Operação | Resultado |
|---|---|
| `GET /health` | `200` com `{ ok: true, db: true }` |
| `POST /auth/login` | `200` (usuário admin de teste criado antes da runtime) |
| `GET /auth/me` | `200`, perfil `admin` |
| `GET /tickets` | `200`, total `12` |
| `GET /tickets/:id` | `200` |
| `GET /tickets/stats` | `200` (`ativos`, `atrasados`, `recentes`, `resolvidos`) |
| `GET /lookups` | `200` (8 grupos) |
| `POST /tickets` | `201`; status inicial `aberto` |
| `PUT /tickets/:id` | `200` |
| `GET /tickets/export` | `200`, CSV com cabeçalho e ~3,1 KB |
| `DELETE /tickets/:id` | `200` |
| `POST /auth/logout` | `200`; token rejeitado depois (`401`) |

Ajustes necessários após o teste:

- Restaurar um dump antigo **exige** `npm run db:migrate` antes de subir a API
  atual (o dump não tem `schema_migrations` nem `status.chave`).
- O `psql` não está no `PATH` desta máquina; use o caminho completo
  `C:\Program Files\PostgreSQL\18\bin\psql.exe`.
- O banco e a role de teste foram removidos ao final (`drop database ... with
  (force)`), sem resíduos no ambiente.

## 3. Alertas

Configure alertas para:

| Sinal | Limite inicial sugerido | Ação |
|---|---|---|
| `/health` com `db:false` ou indisponível | 2 minutos | verificar banco, rede e credenciais |
| `/health/live` indisponível | 1 minuto | verificar processo/instância |
| Erros 5xx | > 1% por 5 min | logs do Render e pool do banco |
| 401 anormal | pico > 3x a média | tentativa de uso de token revogado/força bruta |
| 403 anormal | pico > 3x a média | revisar perfil e regras de acesso |
| Rate limit atingido | aumento súbito | confirmar se é abuso ou limite baixo |
| Falha de conexão PostgreSQL | qualquer | validar CA, senha e disponibilidade |

Os logs do rate limit são emitidos com rota, IP e chave, sem token nem senha. O
erro 500 é registrado pelo handler global. Não imprima `DATABASE_URL`, JWT,
senhas ou chaves de e-mail nos logs.

Ajuste os limites com métricas reais:

```env
AUTH_RATE_LIMIT_MAX=20
EXPORT_RATE_LIMIT_USER_MAX=5
EXPORT_RATE_LIMIT_IP_MAX=20
STATS_RATE_LIMIT_USER_MAX=60
STATS_RATE_LIMIT_IP_MAX=120
```

Com mais de uma instância, configure `RATE_LIMIT_REDIS_URL`. Sem armazenamento
compartilhado, cada processo tem seu próprio contador.

## 4. Rollback de deploy

1. No Render, use **Rollback** para o deploy anterior.
2. Migrações são forward-only. Se a versão anterior não entende o schema novo,
   restaure o backup em um banco de teste, valide e só então faça a troca.
3. Para reverter um objeto específico, escreva uma nova migração (por exemplo,
   `004_revert_x.sql`) em vez de editar a anterior.
4. Confirme `/health`, login, abertura de chamado e exportação após o rollback.

## 5. Recuperação e rotação de credenciais

Se uma credencial foi exposta (log, captura, histórico, backup):

1. Gere uma nova senha/chave forte.
2. Atualize o segredo no provedor (Render/Supabase/Resend/Redis).
3. Faça deploy/reinício.
4. Revogue a credencial antiga no provedor.
5. Se o `JWT_SECRET` foi exposto, todos os tokens antigos ficam inválidos após o
   novo deploy. Para revogar sem trocar o segredo, incremente `token_version`
   dos usuários afetados.
6. Verifique acessos anormais nos logs e, se necessário, desative usuários.
7. Registre o incidente sem incluir o valor da credencial.

Contas de demonstração (`ana@`, `bruno@`, `carla@`, `diego@exemplo.com`) usam
senha conhecida. Em ambiente publicado:

```powershell
npm run disable-demo-users
```

O `seed:demo` é bloqueado quando `NODE_ENV=production` e não existe flag para
liberá-lo.

## 6. Auditoria de segredos

- O `.env` não é versionado; confirme com `git ls-files | Select-String .env`.
- O histórico do Git foi verificado: os arquivos versionados contêm apenas
  placeholders (`troque-por-...`, `SUA_SENHA`, `SEU_REF`).
- Backups (`database/help360_backup_*.sql`) não são versionados e devem ser
  removidos/rotacionados se tiverem sido compartilhados.
- Antes de publicar, rode `npm run deploy:check` e confirme que nenhum valor
  real aparece no diff.
- Nunca coloque a CA privada, a senha do banco, o `service_role` ou chaves de
  e-mail no frontend.
