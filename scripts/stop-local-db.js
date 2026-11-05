// Encerra o PostgreSQL local (pg_ctl stop -m fast). Uso: npm run db:local:stop
const fs = require('fs'),
  path = require('path'),
  { spawnSync } = require('child_process');

const root = path.join(__dirname, '..'),
  DIR = path.join(root, '.pgdata');
const plat =
  process.platform === 'win32'
    ? 'windows-x64'
    : process.platform === 'darwin'
      ? process.arch === 'arm64'
        ? 'darwin-arm64'
        : 'darwin-x64'
      : process.arch === 'arm64'
        ? 'linux-arm64'
        : 'linux-x64';
const pgCtl = path.join(
  root,
  'node_modules',
  '@embedded-postgres',
  plat,
  'native',
  'bin',
  process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl',
);

if (!fs.existsSync(DIR)) {
  console.log('Cluster local ainda não inicializado (.pgdata não existe).');
  process.exit(0);
}
if (!fs.existsSync(pgCtl)) {
  console.error('pg_ctl não encontrado em', pgCtl);
  process.exit(1);
}
const r = spawnSync(pgCtl, ['-D', DIR, 'stop', '-m', 'fast', '-w'], {
  stdio: 'inherit',
});
process.exit(r.status ?? 0);
