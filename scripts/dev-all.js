// Orquestrador de desenvolvimento: sobe banco + API + frontend.
// HELP360_DB_EXTERNAL=1 indica que o banco foi iniciado em outro terminal.
// Uso: node scripts/dev-all.js [BACKEND] [FRONTEND]
// Ctrl+C encerra tudo (banco, API e frontend) de uma vez.
const path = require('path');
const net = require('net');
const { spawn, execFileSync } = require('child_process');

const BACKEND = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const FRONTEND = path.resolve(
  process.argv[3] || path.join(BACKEND, '..', 'helpDesk-frontend'),
);

const isWin = process.platform === 'win32';
const externalDb = process.env.HELP360_DB_EXTERNAL === '1';
// Porta do PostgreSQL já iniciado externamente (ex.: serviço instalado na 5433).
const dbPort = Number(process.env.HELP360_DB_PORT) || 5432;
const useColor =
  !!process.env.WT_SESSION ||
  (process.platform !== 'win32' && !!process.stdout.isTTY);
const paint = (code) => (useColor ? `\x1b[${code}m` : '');
const TAG = {
  db: paint(36) + '[db] ' + paint(0),
  api: paint(32) + '[api] ' + paint(0),
  web: paint(35) + '[web] ' + paint(0),
  sys: paint(33) + '[sys] ' + paint(0),
};

const children = new Set();
let shuttingDown = false;

const prefixStream = (tag, stream) => {
  let buf = '';
  const flush = (line) => {
    if (line.trim()) process.stdout.write(TAG[tag] + line + '\n');
  };
  stream.on('data', (chunk) => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    lines.forEach(flush);
  });
  stream.on('end', () => {
    flush(buf);
    buf = '';
  });
};

const killTree = (pid) => {
  if (!pid) return;
  try {
    if (isWin)
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    else process.kill(-pid, 'SIGTERM'); // children rodam com detached no Unix
  } catch {
    /* processo já morreu */
  }
};

const shutdown = (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(
    `\n${TAG.sys}Encerrando ${externalDb ? 'API e frontend' : 'banco, API e frontend'}...`,
  );
  for (const child of [...children]) killTree(child.pid);
  const t = setTimeout(() => process.exit(code), 5000);
  t.unref();
};

const spawnChild = (tag, command, args, cwd) => {
  const child = spawn(command, args, {
    cwd,
    shell: true, // npm é .cmd no Windows
    env: process.env,
    ...(isWin ? {} : { detached: true }),
  });
  children.add(child);
  prefixStream(tag, child.stdout);
  prefixStream(tag, child.stderr);
  child.on('exit', (code) => {
    children.delete(child);
    if (shuttingDown) {
      if (children.size === 0) process.exit(code ?? 0);
      return;
    }
    if (code && code !== 0) {
      console.error(
        `${TAG.sys}[${tag}] terminou com código ${code}. Encerrando os demais...`,
      );
      shutdown(code);
    } else {
      // Ex.: banco detectou PostgreSQL já rodando e saiu com 0 — normal, segue o fluxo.
      console.log(`${TAG.sys}[${tag}] finalizou (código ${code ?? 0}).`);
      if (children.size === 0) process.exit(0);
    }
  });
  return child;
};

const waitForPort = (port, host, timeoutMs) =>
  new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const attempt = () => {
      const s = net.connect({ port, host });
      s.once('connect', () => {
        s.destroy();
        resolve();
      });
      s.once('error', () => {
        if (Date.now() > deadline)
          reject(new Error(`timeout esperando ${host}:${port}`));
        else setTimeout(attempt, 300);
      });
    };
    attempt();
  });

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('SIGHUP', () => shutdown(0));

(async () => {
  console.log(`${TAG.sys}Backend : ${BACKEND}`);
  console.log(`${TAG.sys}Frontend: ${FRONTEND}`);

  // 1) Banco
  if (externalDb) {
    console.log(
      `${TAG.sys}Aguardando o PostgreSQL iniciado no terminal separado...`,
    );
  } else {
    console.log(`${TAG.sys}Subindo o banco...`);
    spawnChild('db', 'npm', ['run', 'db:local'], BACKEND);
  }
  try {
    await waitForPort(dbPort, '127.0.0.1', 120000);
    console.log(`${TAG.sys}Banco pronto em 127.0.0.1:${dbPort}.`);
  } catch {
    console.error(
      `${TAG.sys}O banco nao ficou pronto a tempo. Veja as linhas [db] acima.`,
    );
    return shutdown(1);
  }

  // 2) API
  console.log(`${TAG.sys}Subindo a API...`);
  spawnChild('api', 'node', ['scripts/dev-reset.js'], BACKEND);
  try {
    await waitForPort(3000, '127.0.0.1', 60000);
    console.log(`${TAG.sys}API pronta em http://localhost:3000.`);
  } catch {
    console.warn(
      `${TAG.sys}API demorou para responder; o frontend sera iniciado mesmo assim.`,
    );
  }

  // 3) Frontend
  console.log(`${TAG.sys}Subindo o frontend...`);
  spawnChild('web', 'npm', ['run', 'dev'], FRONTEND);

  console.log(
    `\n${TAG.sys}============================================================`,
  );
  console.log(`${TAG.sys}  Tudo no ar! Abra: http://localhost:5173`);
  console.log(`${TAG.sys}  Login: admin@exemplo.com / SenhaForte123`);
  console.log(
    externalDb
      ? `${TAG.sys}  Ctrl+C encerra API/frontend; use stop-help360.bat para parar o banco.`
      : `${TAG.sys}  Para encerrar: Ctrl+C (encerra banco, API e frontend)`,
  );
  console.log(
    `${TAG.sys}============================================================\n`,
  );
})().catch((e) => {
  console.error(`${TAG.sys}Falha na inicializacao:`, e);
  shutdown(1);
});
