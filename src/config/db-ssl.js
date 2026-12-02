// Regras de TLS do PostgreSQL usadas pela API e pelos scripts operacionais.
// A CA é sempre um arquivo externo ao repositório (DB_SSL_CA). Em produção é
// obrigatório informar a CA do provedor ou "system" para usar o trust store do
// sistema operacional.
const fs = require('fs');
const path = require('path');

const isProduction = (env) => env.NODE_ENV === 'production';

function loadCa(env) {
  const value = String(env.DB_SSL_CA || '').trim();
  if (!value || value === 'system') return undefined;

  const file = path.resolve(value);
  if (!fs.existsSync(file))
    throw new Error(`DB_SSL_CA aponta para um arquivo inexistente: ${file}`);

  const pem = fs.readFileSync(file, 'utf8');
  if (!pem.includes('BEGIN CERTIFICATE'))
    throw new Error(`DB_SSL_CA não contém um certificado PEM válido: ${file}`);

  return pem;
}

function buildSsl(env = process.env) {
  const caSetting = String(env.DB_SSL_CA || '').trim();
  if (env.DB_SSL === 'false') {
    if (isProduction(env))
      throw new Error(
        'DB_SSL=false não é permitido em produção: configure DB_SSL=true e DB_SSL_CA',
      );
    return false;
  }

  if (isProduction(env) && env.DB_SSL !== 'true')
    throw new Error('DB_SSL deve ser true em produção');

  const ca = loadCa(env);
  if (isProduction(env) && !ca && caSetting !== 'system')
    throw new Error(
      'DB_SSL_CA é obrigatório em produção. Informe o arquivo da CA do provedor ou DB_SSL_CA=system',
    );

  return {
    rejectUnauthorized: true,
    ...(ca ? { ca } : {}),
  };
}

module.exports = { buildSsl, loadCa };
