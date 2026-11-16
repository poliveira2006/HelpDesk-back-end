const bcrypt = require('bcryptjs'),
  crypto = require('crypto'),
  AppError = require('../../shared/AppError');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
module.exports = (repo, { sign, mail, log }) => ({
  async login({ email, senha }) {
    const u = await repo.findByEmail(email);
    if (!u) throw new AppError(404, 'Usuário não encontrado');
    if (!(await bcrypt.compare(senha, u.senha_hash)))
      throw new AppError(401, 'Senha incorreta');
    return {
      token: sign({ id: u.id, nome: u.nome, perfil: u.perfil }),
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
  // confere a senha atual e grava a nova
  async trocarSenha(userId, { senhaAtual, novaSenha }) {
    const u = await repo.findByIdHash(userId);
    if (!u || !(await bcrypt.compare(senhaAtual, u.senhaHash)))
      throw new AppError(401, 'Senha atual incorreta');
    await repo.setPassword(userId, await bcrypt.hash(novaSenha, 12));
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
