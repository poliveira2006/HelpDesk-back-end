// executa fn(client) dentro de uma transação
module.exports = async (db, fn) => {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    // Uma falha no ROLLBACK não deve esconder o erro original da operação.
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
};
