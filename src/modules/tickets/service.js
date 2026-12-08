const AppError = require('../../shared/AppError');
const { EXPORT_COLUMNS } = require('./columns');
const cell = (v) => {
  v = v instanceof Date ? v.toISOString() : String(v ?? '');
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  return `"${v.replace(/"/g, '""')}"`;
};
const nf = () => new AppError(404, 'Ticket não encontrado');
const deny = () => new AppError(403, 'Sem permissão');
const isStaff = (u) => u && (u.perfil === 'analista' || u.perfil === 'admin');
module.exports = (repo) => ({
  // equipe vê o panorama global; demais usuários veem apenas os próprios tickets
  stats: (dias, user) => repo.stats(dias, isStaff(user) ? null : user.id),
  resolutions: (user) => repo.resolutions(isStaff(user) ? null : user.id),
  list: async (f, user) => {
    const ff = isStaff(user) ? f : { ...f, scope: 'meus' }; // solicitante só vê os próprios tickets
    return {
      ...(await repo.list(ff, user.id)),
      page: f.page,
      pageSize: f.pageSize,
    };
  },
  async exportCsv(f, uid) {
    const rows = await repo.exportRows(f, uid);
    // O cabeçalho vem da lista fixa de colunas: uma exportação sem resultados
    // continua tendo todas as colunas, em vez de apenas "id".
    return (
      '\ufeff' +
      [
        EXPORT_COLUMNS.join(';'),
        ...rows.map((r) => EXPORT_COLUMNS.map((c) => cell(r[c])).join(';')),
      ].join('\r\n')
    );
  },
  async get(id, user) {
    const t = await repo.findById(id);
    if (!t) throw nf();
    const own = t.solicitanteId === user.id || t.responsavelId === user.id;
    if (!isStaff(user) && !own) throw deny();
    let msgs = await repo.messages(id);
    if (!isStaff(user)) msgs = msgs.filter((m) => m.publico); // esconde notas internas de não-equipe
    t.mensagens = msgs;
    return t;
  },
  async create(b, user) {
    // Somente a equipe pode definir o responsável na abertura. Para os demais,
    // o campo é ignorado (o backend não confia apenas na interface).
    const staff = isStaff(user);
    const payload = {
      ...b,
      responsavelId: staff ? (b.responsavelId ?? null) : null,
      publico: staff ? b.publico : true,
    };
    return { id: await repo.create(payload, user.id) };
  },
  async update(id, b, user) {
    let { comentario, publico, ...campos } = b;
    const t = await repo.findById(id);
    if (!t) throw nf();
    const own = t.solicitanteId === user.id || t.responsavelId === user.id;
    if (!isStaff(user)) {
      if (!own) throw deny();
      if (Object.keys(campos).length)
        throw new AppError(
          403,
          'Solicitantes/responsáveis não podem alterar campos; envie apenas um comentário',
        );
      comentario = typeof comentario === 'string' ? comentario.trim() : '';
      if (!comentario) throw new AppError(400, 'Envie um comentário');
      publico = true; // solicitante não cria nota interna
    }
    if (!(await repo.update(id, campos, comentario, publico, user.id)))
      throw nf();
    return { ok: true };
  },
  async remove(id, user) {
    const t = await repo.findById(id);
    if (!t) throw nf();
    if (!isStaff(user)) throw deny();
    if (!(await repo.remove(id))) throw nf();
    return { ok: true };
  },
  async work(id, uid) {
    const t = await repo.assign(id, uid);
    if (!t) throw nf();
    return t;
  },
});
