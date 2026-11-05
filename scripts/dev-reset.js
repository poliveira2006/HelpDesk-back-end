// Libera a porta do servidor (caso um processo --watch órfão a esteja segurando)
// e em seguida sobe o servidor em modo dev.
// uso: npm run dev:reset
const { execSync, spawn } = require('child_process');
const net = require('net');
const path = require('path');
require('dotenv').config();

const port = Number(process.env.PORT) || 3000;
const root = path.join(__dirname, '..');

// Descobre PIDs que estão escutando na porta (Windows via netstat, Unix via lsof).
const findPids = () => {
  const pids = new Set();
  try {
    if (process.platform === 'win32') {
      const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
      for (const line of out.split(/\r?\n/)) {
        const m = line.match(
          /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/,
        );
        if (m && Number(m[1]) === port) pids.add(Number(m[2]));
      }
    } else {
      const out = execSync(`lsof -ti tcp:${port} -sTCP:LISTEN`, {
        encoding: 'utf8',
      });
      for (const pid of out.split('\n'))
        if (pid.trim()) pids.add(Number(pid.trim()));
    }
  } catch {
    /* nada escutando / comando indisponível */
  }
  return [...pids];
};

const freePort = () => {
  const pids = findPids();
  if (!pids.length) return console.log(`Porta ${port} já está livre.`);
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL');
      console.log(`Encerrado processo órfão PID ${pid} na porta ${port}.`);
    } catch (e) {
      console.warn(`Não consegui encerrar o PID ${pid}: ${e.message}`);
    }
  }
};

// Espera a porta parar de responder antes de subir o servidor.
const waitPort = () =>
  new Promise((resolve) => {
    const deadline = Date.now() + 5000;
    const attempt = () => {
      const s = net.connect({ port, host: '127.0.0.1' });
      s.once('connect', () => {
        s.destroy();
        Date.now() < deadline ? setTimeout(attempt, 200) : resolve();
      });
      s.once('error', () => resolve());
    };
    attempt();
  });

(async () => {
  freePort();
  await waitPort();
  console.log('Iniciando servidor em modo dev...\n');
  const child = spawn('node', ['--watch', 'src/server.js'], {
    cwd: root,
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 0));
})();
