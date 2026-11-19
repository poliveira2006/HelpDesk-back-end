require('dotenv').config();

const e = process.env;
const port = Number.parseInt(e.PORT || '3000', 10);

if (!e.DATABASE_URL) throw new Error('DATABASE_URL ausente');
if (!e.JWT_SECRET || e.JWT_SECRET.length < 16)
  throw new Error('JWT_SECRET ausente ou curto demais');

const isProd = e.NODE_ENV === 'production';
const mailFrom = e.MAIL_FROM || e.SMTP_FROM || 'HelpDesk <no-reply@localhost>';

if (isProd && !e.RESEND_API_KEY && !e.SMTP_HOST)
  console.warn(
    '[mail] sem provedor configurado: defina RESEND_API_KEY (HTTPS) ou SMTP_*',
  );

module.exports = {
  isProd,
  port: Number.isFinite(port) && port > 0 ? port : 3000,
  jwtSecret: e.JWT_SECRET,
  databaseUrl: e.DATABASE_URL,
  dbSsl: e.DB_SSL !== 'false',
  appUrl: e.APP_URL || 'http://localhost:3000',
  corsOrigin: (e.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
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
