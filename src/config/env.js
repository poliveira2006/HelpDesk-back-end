require('dotenv').config();

const { buildSsl } = require('./db-ssl');

const e = process.env;
const port = Number.parseInt(e.PORT || '3000', 10);
const isProd = e.NODE_ENV === 'production';
// Em produção os logs são JSON puro. No Docker local a imagem não instala
// pino-pretty (devDependency), então LOG_PRETTY=false evita depender dele.
const prettyLogs = !isProd && e.LOG_PRETTY !== 'false';

if (!e.DATABASE_URL) throw new Error('DATABASE_URL ausente');
if (!e.JWT_SECRET || e.JWT_SECRET.length < 16)
  throw new Error('JWT_SECRET ausente ou curto demais');
if (isProd && e.JWT_SECRET.length < 32)
  throw new Error('JWT_SECRET deve ter ao menos 32 caracteres em produção');

const mailFrom = e.MAIL_FROM || e.SMTP_FROM || 'HelpDesk <no-reply@localhost>';

// Atrás de proxy (Render/Vercel) precisa confiar no X-Forwarded-For para o
// rate limit usar o IP real. "true" é convertido para 1 hop: confiar em toda a
// cadeia permitiria spoofing do cabeçalho por quem fala direto com a API.
const parseTrustProxy = (value) => {
  if (value === undefined || value === '') return isProd ? 1 : false;
  if (value === 'false') return false;
  if (value === 'true') return 1;
  const hops = Number(value);
  if (Number.isInteger(hops) && hops >= 0) return hops;
  return value; // IP/CIDR ou lista separada por vírgula, aceita pelo Fastify
};

const positiveInt = (value, fallback) => {
  const n = Number.parseInt(value || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Em desenvolvimento o frontend Vite roda em 5173. Em produção o deploy-check
// exige APP_URL, porque o link de recuperação de senha aponta para o frontend.
const appUrl = e.APP_URL || (isProd ? '' : 'http://localhost:5173');

if (isProd && !appUrl)
  console.warn(
    '[mail] APP_URL ausente: o link de recuperação de senha ficará inválido',
  );

if (isProd && !e.RESEND_API_KEY && !e.SMTP_HOST)
  console.warn(
    '[mail] sem provedor configurado: defina RESEND_API_KEY (HTTPS) ou SMTP_*',
  );

if (isProd && !e.RATE_LIMIT_REDIS_URL)
  console.warn(
    '[rate-limit] sem RATE_LIMIT_REDIS_URL: os limites valem por processo. Use Redis se houver mais de uma instância',
  );

module.exports = {
  isProd,
  port: Number.isFinite(port) && port > 0 ? port : 3000,
  jwtSecret: e.JWT_SECRET,
  databaseUrl: e.DATABASE_URL,
  // Em produção exige DB_SSL=true + DB_SSL_CA (ou DB_SSL_CA=system).
  dbSsl: buildSsl(e),
  dbPoolMax: positiveInt(e.DB_POOL_MAX, 10),
  dbStatementTimeoutMs: positiveInt(e.DB_STATEMENT_TIMEOUT_MS, 30000),
  dbConnectTimeoutMs: positiveInt(e.DB_CONNECT_TIMEOUT_MS, 5000),
  dbConnectRetries: positiveInt(e.DB_CONNECT_RETRIES, 5),
  trustProxy: parseTrustProxy(e.TRUST_PROXY),
  logPretty: prettyLogs,
  appUrl,
  corsOrigin: (e.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  rateLimitRedisUrl: e.RATE_LIMIT_REDIS_URL || '',
  rateLimits: {
    auth: {
      max: positiveInt(e.AUTH_RATE_LIMIT_MAX, 20),
      timeWindow: e.AUTH_RATE_LIMIT_WINDOW || '15 minutes',
    },
    // Limite por destinatário no /auth/forgot: evita email bombing mesmo com
    // muitos IPs. O e-mail é normalizado e hasheado antes de virar chave.
    forgotEmail: {
      max: positiveInt(e.FORGOT_RATE_LIMIT_MAX, 3),
      timeWindow: e.FORGOT_RATE_LIMIT_WINDOW || '1 hour',
    },
    export: {
      ipMax: positiveInt(e.EXPORT_RATE_LIMIT_IP_MAX, 20),
      userMax: positiveInt(e.EXPORT_RATE_LIMIT_USER_MAX, 5),
      timeWindow: e.EXPORT_RATE_LIMIT_WINDOW || '1 minute',
    },
    stats: {
      ipMax: positiveInt(e.STATS_RATE_LIMIT_IP_MAX, 120),
      userMax: positiveInt(e.STATS_RATE_LIMIT_USER_MAX, 60),
      timeWindow: e.STATS_RATE_LIMIT_WINDOW || '1 minute',
    },
    list: {
      ipMax: positiveInt(e.LIST_RATE_LIMIT_IP_MAX, 300),
      userMax: positiveInt(e.LIST_RATE_LIMIT_USER_MAX, 120),
      timeWindow: e.LIST_RATE_LIMIT_WINDOW || '1 minute',
    },
    write: {
      ipMax: positiveInt(e.WRITE_RATE_LIMIT_IP_MAX, 120),
      userMax: positiveInt(e.WRITE_RATE_LIMIT_USER_MAX, 60),
      timeWindow: e.WRITE_RATE_LIMIT_WINDOW || '1 minute',
    },
  },
  mail: {
    resendApiKey: e.RESEND_API_KEY || '',
    from: mailFrom,
  },
  smtp: {
    host: e.SMTP_HOST,
    port: Number.parseInt(e.SMTP_PORT || '587', 10) || 587,
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
  },
};
