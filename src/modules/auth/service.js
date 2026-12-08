const bcrypt = require('bcryptjs'),
  crypto = require('crypto'),
  AppError = require('../../shared/AppError');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
// hash descartável usado quando o e-mail não existe, para que o tempo de
// resposta do login seja o mesmo e não revele quais usuários estão cadastrados
const DUMMY_HASH =
  '$2a$12$bh7OyvxR54mDm5jpnOvpVuskX0BjIvyGKGtcA2XWPB0HDOGGwXwXG';
module.exports = (repo, { sign, mail, log }) => ({
  async login({ email, senha }) {
    const u = await repo.findByEmail(email);
    const senhaOk = await bcrypt.compare(senha, u?.senha_hash || DUMMY_HASH);
    // mensagem única para não revelar se o e-mail existe
    if (!u || !senhaOk)
      throw new AppError(401, 'Usuário ou senha incorretos');
    return {
      // token_version permite revogar todos os tokens do usuário sem estado
      // extra no servidor (basta incrementar a coluna no banco).
      token: sign({
        id: u.id,
        nome: u.nome,
        perfil: u.perfil,
        tv: u.token_version,
      }),
      user: {
        id: u.id,
        nome: u.nome,
        cargo: u.cargo,
        email: u.email,
        perfil: u.perfil,
      },
    };
  },
  async me(userId) {
    const u = await repo.findById(userId);
    if (!u) throw new AppError(404, 'Usuário não encontrado');
    return {
      user: {
        id: u.id,
        nome: u.nome,
        cargo: u.cargo,
        email: u.email,
        perfil: u.perfil,
      },
    };
  },
  async logout(userId) {
    const r = await repo.bumpTokenVersion(userId);
    if (!r || r.rowCount === 0)
      throw new AppError(401, 'Sessão inválida. Faça login novamente');
  },
  // confere a senha atual e grava a nova; o token_version é incrementado no
  // mesmo UPDATE, então todas as sessões antigas deixam de valer.
  async trocarSenha(userId, { senhaAtual, novaSenha }) {
    const u = await repo.findByIdHash(userId);
    if (!u || !(await bcrypt.compare(senhaAtual, u.senhaHash)))
      throw new AppError(401, 'Senha atual incorreta');
    const r = await repo.setPassword(userId, await bcrypt.hash(novaSenha, 12));
    if (!r || r.rowCount === 0)
      throw new AppError(401, 'Usuário inativo. Faça login novamente');
  },
  async forgot({ email }) {
    const u = await repo.findByEmail(email);
    if (!u) return; // resposta idêntica exista ou não
    const token = crypto.randomBytes(32).toString('hex');
    await repo.createReset(u.id, sha(token));
    mail.sendReset(email, token).catch((e) => log.error(e));
  },
  async reset({ token, senha }) {
    const r = await repo.resetPassword(
      sha(token),
      await bcrypt.hash(senha, 12),
    );
    if (!r) throw new AppError(400, 'Link inválido ou expirado');
  },
});
