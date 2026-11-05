const nodemailer = require('nodemailer'),
  env = require('../config/env');
const tx = nodemailer.createTransport({
  host: env.smtp.host,
  port: env.smtp.port,
  auth: env.smtp.auth,
});
exports.sendReset = (to, token) =>
  tx.sendMail({
    from: env.smtp.from,
    to,
    subject: 'Recuperação de senha',
    text: `Redefina sua senha (válido por 30 min): ${env.appUrl}/#/redefinir-senha?token=${token}`,
  });
