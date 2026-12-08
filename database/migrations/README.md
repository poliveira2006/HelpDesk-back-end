# Migrações do banco

Os arquivos `NNN_descricao.sql` são aplicados **em ordem** pelo comando:

```bash
MIGRATION_DATABASE_URL="postgresql://..." DB_SSL=true DB_SSL_CA=/caminho/ca.pem npm run db:migrate
```

Regras:

- Use a conta **operacional** (dona do schema), nunca a conta runtime da API.
- A conta runtime não recebe acesso a `schema_migrations`; preserve a separação
  entre `MIGRATION_DATABASE_URL` e `DATABASE_URL`.
- Cada arquivo roda em uma transação. Se falhar, o processo para e nada daquele
  arquivo é gravado.
- O controle fica na tabela `schema_migrations`.
- Em banco novo, o runner aplica `database/schema.sql` como baseline e depois as
  migrações pendentes.
- Em banco que já existe, o runner registra o baseline e aplica apenas as
  migrações pendentes.
- A migração `004` tenta habilitar `pg_trgm` para índices de busca textual. Se a
  conta operacional não puder criar a extensão, os índices GIN são ignorados e a
  busca continua funcionando sem essa otimização.
- Nunca edite uma migração já aplicada em produção; crie a próxima.
- Para reverter, prefira restaurar um backup ou escrever uma migração nova. Um
  rollback manual deve ser documentado no chamado de operação.
