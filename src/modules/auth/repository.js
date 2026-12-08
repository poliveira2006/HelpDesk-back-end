const tx = require('../../shared/tx');
const AppError = require('../../shared/AppError');

const normalizeEmail = (email) => {
  const value = String(email ?? '').trim().toLowerCase();
  return value || null;
};

const RESET_INVALIDO = () => new AppError(400, 'Link inválido ou expirado');

module.exports = (db) => ({
  findByEmail: async (email) => {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) return null;

    return (
      await db.query('select * from usuarios where email=$1 and ativo', [
        normalizedEmail,
      ])
    ).rows[0];
  },
  findById: async (id) =>
    (
      await db.query(
        'select id, nome, cargo, email, perfil from usuarios where id=$1 and ativo',
        [id],
      )
    ).rows[0],
  findByIdHash: async (id) =>
    (
      await db.query(
        'select id, senha_hash as "senhaHash" from usuarios where id=$1 and ativo',
        [id],
      )
    ).rows[0],
  // Troca de senha invalida as sessões existentes no mesmo UPDATE.
  setPassword: (uid, senhaHash) =>
    db.query(
      'update usuarios set senha_hash=$2, token_version=token_version+1 where id=$1 and ativo',
      [uid, senhaHash],
    ),
  // Logout explícito: incrementar token_version revoga imediatamente todos os
  // JWTs emitidos para o usuário.
  bumpTokenVersion: (uid) =>
    db.query(
      'update usuarios set token_version=token_version+1 where id=$1 and ativo',
      [uid],
    ),
  // Ao emitir um novo link, os links anteriores do mesmo usuário deixam de valer.
  createReset: (uid, hash) =>
    tx(db, async (c) => {
      await c.query(
        'update password_resets set usado=true where usuario_id=$1 and not usado',
        [uid],
      );
      return c.query(
        "insert into password_resets(usuario_id,token_hash,expira) values($1,$2,now()+interval '30 minutes')",
        [uid, hash],
      );
    }),
  // Consome o token de forma condicional e só então altera a senha, tudo na
  // mesma transação. Em chamadas concorrentes, apenas uma consegue o UPDATE
  // ... RETURNING do token; as demais encontram a linha já usada.
  resetPassword: (hash, senhaHash) =>
    tx(db, async (c) => {
      const r = (
        await c.query(
          `update password_resets
              set usado=true
            where token_hash=$1 and not usado and expira>now()
            returning id, usuario_id as "usuarioId"`,
          [hash],
        )
      ).rows[0];
      if (!r) return null;

      const u = await c.query(
        `update usuarios
            set senha_hash=$2, token_version=token_version+1
          where id=$1 and ativo
          returning id`,
        [r.usuarioId, senhaHash],
      );
      // Usuário inativo: o throw desfaz o consumo do token (rollback).
      if (u.rowCount === 0) throw RESET_INVALIDO();
      return r;
    }),
});
