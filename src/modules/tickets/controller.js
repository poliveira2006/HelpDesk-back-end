module.exports = (svc) => ({
  stats: (req) => svc.stats(req.query.dias, req.user),
  resolutions: (req) => svc.resolutions(req.user),
  list: (req) => svc.list(req.query, req.user),
  exportCsv: async (req, reply) =>
    reply
      .header('Content-Disposition', 'attachment; filename=tickets.csv')
      .type('text/csv; charset=utf-8')
      .send(await svc.exportCsv(req.query, req.user.id)),
  get: (req) => svc.get(req.params.id, req.user),
  create: async (req, reply) =>
    reply.code(201).send(await svc.create(req.body, req.user)),
  update: (req) => svc.update(req.params.id, req.body, req.user),
  remove: (req) => svc.remove(req.params.id, req.user),
  work: (req) => svc.work(req.params.id, req.user.id),
});
