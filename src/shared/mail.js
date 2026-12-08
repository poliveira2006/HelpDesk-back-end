const nodemailer = require('nodemailer'),
  env = require('../config/env');

// SMTP só é criado quando existe host configurado (fallback para uso local).
const smtp = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth:
        env.smtp.auth.user && env.smtp.auth.pass ? env.smtp.auth : undefined,
    })
  : null;

// Resend usa HTTPS (porta 443), então funciona em hospedagens que bloqueiam
// SMTP de saída (caso das instâncias free do Render).
async function viaResend(to, subject, text) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.mail.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.mail.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

async function send(to, subject, text) {
  if (env.mail.resendApiKey) return viaResend(to, subject, text);
  if (smtp) return smtp.sendMail({ from: env.mail.from, to, subject, text });
  if (!env.isProd) {
    console.warn(
      '[mail] nenhum provedor configurado (RESEND_API_KEY ou SMTP_HOST)',
    );
    return null;
  }
  throw new Error(
    'Nenhum provedor de e-mail configurado (defina RESEND_API_KEY ou SMTP_*)',
  );
}

module.exports = {
  sendReset: async (to, token) => {
    if (!to || !token) return null;
    if (!env.appUrl)
      throw new Error(
        'APP_URL não configurada para montar o link de recuperação de senha',
      );
    const link = `${env.appUrl}/#/redefinir-senha?token=${token}`;
    return send(
      to,
      'Recuperação de senha',
      `Redefina sua senha (válido por 30 min): ${link}`,
    );
  },
};
