-- 003 — integridade e busca dos links de redefinição de senha
-- Um mesmo hash não pode existir duas vezes; o índice parcial acelera a
-- invalidação dos links pendentes quando um novo é emitido.
-- Bancos criados pelo schema antigo têm um índice NÃO único com este nome.
-- Remova-o antes de criar a garantia de unicidade com o nome novo.
drop index if exists password_resets_token_hash_idx;

create unique index if not exists password_resets_token_hash_uniq_idx
    on password_resets(token_hash);

create index if not exists password_resets_usuario_pendente_idx
    on password_resets(usuario_id) where not usado;
