-- 002 — revogação automática ao desativar usuário ou mudar o perfil
-- O incremento também acontece quando a alteração é feita por script ou SQL
-- manual, não apenas pela API.
create or replace function usuarios_bump_token_version() returns trigger
language plpgsql as $$
begin
    if new.perfil is distinct from old.perfil
       or new.ativo is distinct from old.ativo then
        new.token_version := old.token_version + 1;
    end if;
    return new;
end $$;

drop trigger if exists usuarios_bump_token_version on usuarios;
create trigger usuarios_bump_token_version
    before update of perfil, ativo on usuarios
    for each row execute function usuarios_bump_token_version();
