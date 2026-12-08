// Respostas de autenticação não devem ser armazenadas por caches/proxies.
const NO_STORE = 'no-store';

module.exports = (svc) => ({
  login: (req, reply) => {
    reply.header('cache-control', NO_STORE);
    return svc.login(req.body);
  },
  // O preHandler authenticate já carregou o usuário atualizado do banco; não
  // há motivo para consultar a mesma linha novamente.
  me: (req, reply) => {
    reply.header('cache-control', NO_STORE);
    return { user: req.user };
  },
  logout: async (req, reply) => {
    reply.header('cache-control', NO_STORE);
    await svc.logout(req.user.id);
    return { ok: true };
  },
  trocarSenha: async (req, reply) => {
    reply.header('cache-control', NO_STORE);
    await svc.trocarSenha(req.user.id, req.body);
    return { ok: true };
  },
  forgot: async (req, reply) => {
    reply.header('cache-control', NO_STORE);
    await svc.forgot(req.body);
    return { ok: true };
  },
  reset: async (req, reply) => {
    reply.header('cache-control', NO_STORE);
    await svc.reset(req.body);
    return { ok: true };
  },
});
