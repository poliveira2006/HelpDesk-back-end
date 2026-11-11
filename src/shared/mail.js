const nodemailer = require('nodemailer'),
  env = require('../config/env');

const tx = nodemailer.createTransport({
  host: env.smtp.host,
  port: env.smtp.port,
  secure: env.smtp.port === 465,
  auth: env.smtp.host && env.smtp.auth.user && env.smtp.auth.pass ? env.smtp.auth : undefined,
});

exports.sendReset = async (to, token) => {
  if (!env.smtp.host || !to || !token) return null;

  return tx.sendMail({
    from: env.smtp.from,
    to,
    subject: 'Recuperação de senha',
    text: `Redefina sua senha (válido por 30 min): ${env.appUrl}/#/redefinir-senha?token=${token}`,
  });
};
