const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSsl, loadCa } = require('../src/config/db-ssl');

const tmp = (content) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpdesk-ca-'));
  const file = path.join(dir, 'ca.pem');
  if (content !== undefined) fs.writeFileSync(file, content);
  return { dir, file };
};

test('fora de produção, DB_SSL=false desliga o TLS', () => {
  assert.equal(
    buildSsl({ NODE_ENV: 'development', DB_SSL: 'false' }),
    false,
  );
});

test('produção recusa DB_SSL=false', () => {
  assert.throws(
    () => buildSsl({ NODE_ENV: 'production', DB_SSL: 'false' }),
    /DB_SSL=false não é permitido/,
  );
});

test('produção exige DB_SSL=true', () => {
  assert.throws(
    () => buildSsl({ NODE_ENV: 'production' }),
    /DB_SSL deve ser true/,
  );
});

test('produção exige DB_SSL_CA (ou system)', () => {
  assert.throws(
    () => buildSsl({ NODE_ENV: 'production', DB_SSL: 'true' }),
    /DB_SSL_CA é obrigatório/,
  );
  assert.deepEqual(
    buildSsl({ NODE_ENV: 'production', DB_SSL: 'true', DB_SSL_CA: 'system' }),
    { rejectUnauthorized: true },
  );
});

test('DB_SSL_CA válido é incluído e sempre valida o certificado', () => {
  const { dir, file } = tmp(
    '-----BEGIN CERTIFICATE-----\nteste\n-----END CERTIFICATE-----\n',
  );
  try {
    const ssl = buildSsl({
      NODE_ENV: 'production',
      DB_SSL: 'true',
      DB_SSL_CA: file,
    });
    assert.equal(ssl.rejectUnauthorized, true);
    assert.match(ssl.ca, /BEGIN CERTIFICATE/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('arquivo de CA ausente ou inválido falha antes de conectar', () => {
  const { dir, file } = tmp();
  try {
    assert.throws(() => loadCa({ DB_SSL_CA: file }), /inexistente/);
    fs.writeFileSync(file, 'não é um certificado');
    assert.throws(() => loadCa({ DB_SSL_CA: file }), /PEM válido/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
