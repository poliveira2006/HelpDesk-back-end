// Colunas compartilhadas entre a consulta e a exportação CSV. Centralizar aqui
// evita que o cabeçalho do CSV divirja da consulta, inclusive quando não há
// linhas para exportar.
const SELECT_COLUMNS = `t.id, p.nome as prioridade, p.cor, t.titulo, t.criado_em as "criadoEm", t.alterado_em as "alteradoEm", t.previsao_solucao as "previsaoSolucao",
 si.nome as sistema, st.nome as status, c.nome as categoria, e.nome as empresa, r.nome as responsavel, sol.nome as solicitante, cl.nome as classificacao, t.resolvido_em as "resolvidoEm"`;

const EXPORT_COLUMNS = Object.freeze([
  'id',
  'prioridade',
  'cor',
  'titulo',
  'criadoEm',
  'alteradoEm',
  'previsaoSolucao',
  'sistema',
  'status',
  'categoria',
  'empresa',
  'responsavel',
  'solicitante',
  'classificacao',
  'resolvidoEm',
]);

module.exports = { SELECT_COLUMNS, EXPORT_COLUMNS };
