module.exports = (svc) => ({
  login: (req) => svc.login(req.body),
  me: (req) => svc.me(req.user.id),
  trocarSenha: async (req) => {
    await svc.trocarSenha(req.user.id, req.body);
    return { ok: true };
  },
  forgot: async (req) => {
    await svc.forgot(req.body);
    return { ok: true };
  },
  reset: async (req) => {
    await svc.reset(req.body);
    return { ok: true };
  },
});
