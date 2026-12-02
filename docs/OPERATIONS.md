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

Depois suba uma API de teste apontando para `helpdesk_restore`, faça login com um
usuário de teste e abra um chamado. A equipe só considera o backup válido depois
desse teste.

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
