const tx = require('../../shared/tx');

const normalizeEmail = (email) => {
  const value = String(email ?? '').trim().toLowerCase();
  return value || null;
};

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
  setPassword: (uid, senhaHash) =>
    db.query('update usuarios set senha_hash=$2 where id=$1', [
      uid,
      senhaHash,
    ]),
  createReset: (uid, hash) =>
    db.query(
      "insert into password_resets(usuario_id,token_hash,expira) values($1,$2,now()+interval '30 minutes')",
      [uid, hash],
    ),
  // confere validade, troca a senha e marca o token como usado numa única transação
  resetPassword: (hash, senhaHash) =>
    tx(db, async (c) => {
      const r = (
        await c.query(
          'select id, usuario_id as "usuarioId" from password_resets where token_hash=$1 and not usado and expira>now()',
          [hash],
        )
      ).rows[0];
      if (!r) return null;
      await c.query('update usuarios set senha_hash=$2 where id=$1', [
        r.usuarioId,
        senhaHash,
      ]);
      await c.query('update password_resets set usado=true where id=$1', [
        r.id,
      ]);
      return r;
    }),
});
