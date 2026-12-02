-- 001 — versão do token por usuário (revogação de JWT)
-- Seguro para rodar em bancos que já receberam o schema.sql antigo.
alter table usuarios
    add column if not exists token_version int not null default 0;

comment on column usuarios.token_version is
    'Incrementado para revogar todos os JWTs emitidos para o usuário';
