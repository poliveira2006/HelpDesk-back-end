require('dotenv').config();
const e = process.env;
if (!e.DATABASE_URL) throw new Error('DATABASE_URL ausente');
if (!e.JWT_SECRET || e.JWT_SECRET.length < 16)
  throw new Error('JWT_SECRET ausente ou curto demais');
module.exports = {
  isProd: e.NODE_ENV === 'production',
  port: +e.PORT || 3000,
  jwtSecret: e.JWT_SECRET,
  databaseUrl: e.DATABASE_URL,
  dbSsl: e.DB_SSL !== 'false',
  appUrl: e.APP_URL,
  corsOrigin: (e.CORS_ORIGIN || '').split(',').filter(Boolean),
  smtp: {
    host: e.SMTP_HOST,
    port: +e.SMTP_PORT || 587,
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
    from: e.SMTP_FROM,
  },
};
