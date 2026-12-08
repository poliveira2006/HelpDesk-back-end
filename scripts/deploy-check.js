// Valida a configuração de produção antes de publicar.
// Uso: npm run deploy:check   (lê o .env local ou as variáveis do ambiente)
require('dotenv').config();
const { URL } = require('url');

const e = process.env;
const erros = [];
const avisos = [];

const url = (nome, { https = false, caminho = false } = {}) => {
  const v = e[nome];
  if (!v) {
    erros.push(`${nome} não definida`);
    return null;
  }
  try {
    const u = new URL(v);
    if (https && u.protocol !== 'https:') {
      const msg = `${nome} deve usar https`;
      if (e.NODE_ENV === 'production') erros.push(msg);
      else avisos.push(msg);
    }
    if (!caminho && u.pathname !== '/' && u.pathname !== '')
      avisos.push(`${nome} não deve ter caminho/barra no fim`);
    return u;
  } catch {
    erros.push(`${nome} não é uma URL válida`);
    return null;
  }
};

if (e.NODE_ENV !== 'production')
  avisos.push('NODE_ENV != production (isso é esperado só em teste local)');

if (!e.JWT_SECRET || e.JWT_SECRET.length < 32)
  erros.push('JWT_SECRET ausente ou com menos de 32 caracteres');
else if (/troque|segredo/i.test(e.JWT_SECRET))
  erros.push('JWT_SECRET ainda é o valor de exemplo');

const db = url('DATABASE_URL', { caminho: true });
if (db) {
  if (['localhost', '127.0.0.1', '::1'].includes(db.hostname))
    avisos.push(
      `DATABASE_URL aponta para ${db.hostname} — em produção use o Supabase`,
    );
  if (e.NODE_ENV === 'production' && e.DB_SSL !== 'true') {
    erros.push('DB_SSL deve ser true em produção (TLS validado)');
  } else if (e.DB_SSL === 'false') {
    avisos.push('DB_SSL=false — TLS desligado; aceito apenas em desenvolvimento');
  }
  if (e.NODE_ENV === 'production' && !e.DB_SSL_CA)
    erros.push(
      'DB_SSL_CA não definida — informe a CA do provedor ou DB_SSL_CA=system',
    );
  if (
    e.DB_SSL_CA &&
    e.DB_SSL_CA !== 'system' &&
    !require('fs').existsSync(require('path').resolve(e.DB_SSL_CA))
  )
    erros.push(`DB_SSL_CA não encontrada: ${e.DB_SSL_CA}`);
}

if (e.NODE_ENV === 'production' && !e.RATE_LIMIT_REDIS_URL)
  avisos.push(
    'RATE_LIMIT_REDIS_URL não definida — limites valem por processo; use Redis com mais de uma instância',
  );
if (e.TRUST_PROXY === 'true')
  avisos.push(
    'TRUST_PROXY=true confia em qualquer hop; prefira TRUST_PROXY=1 ou o IP/CIDR do proxy',
  );

const cors = (e.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
if (!cors.length)
  erros.push('CORS_ORIGIN vazia — o navegador vai bloquear o frontend');
for (const o of cors)
  if (!o.startsWith('https://'))
    avisos.push(`CORS_ORIGIN com origem não-HTTPS: ${o}`);

// APP_URL é obrigatória em produção (links de recuperação de senha). Em
// desenvolvimento a API usa http://localhost:5173 como padrão.
if (e.NODE_ENV === 'production' || e.APP_URL)
  url('APP_URL', { https: true });

if (!e.RESEND_API_KEY && !e.SMTP_HOST)
  erros.push(
    'Nenhum provedor de e-mail (RESEND_API_KEY ou SMTP_HOST) — recuperação de senha não funcionará',
  );
if (e.SMTP_HOST && !e.RESEND_API_KEY && e.NODE_ENV === 'production')
  avisos.push(
    'SMTP de saída é bloqueado no free do Render — prefira RESEND_API_KEY',
  );

(async () => {
  if (e.DATABASE_URL) {
    let c;
    try {
      c = await require('./lib/pg-client')();
      await c.query('select 1');
      console.log('ok: conexão com o banco');
    } catch (err) {
      erros.push(`não foi possível conectar ao banco: ${err.message}`);
    } finally {
      if (c) await c.end().catch(() => {});
    }
  }

  for (const a of avisos) console.log('aviso:', a);
  if (erros.length) {
    for (const x of erros) console.error('erro:', x);
    process.exit(1);
  }
  console.log('Configuração pronta para deploy.');
})();
