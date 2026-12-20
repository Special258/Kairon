const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

function resolvePythonBin() {
  const winVenv = path.join(__dirname, '.venv', 'Scripts', 'python.exe');
  const posixVenv = path.join(__dirname, '.venv', 'bin', 'python');
  if (fs.existsSync(winVenv)) return `"${winVenv}"`;
  if (fs.existsSync(posixVenv)) return `"${posixVenv}"`;
  return process.platform === 'win32' ? 'py -3.14' : 'python3';
}

function isPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(600);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function main() {
  const portBusy = await isPortListening(8000);
  if (portBusy) {
    console.log('\x1b[32m%s\x1b[0m', '✓ Kairon Unified Platform is already running on http://localhost:8000/dashboard');
    console.log('\x1b[36m%s\x1b[0m', '  Sign-In Portal: http://localhost:8000/');
    process.exit(0);
  }

  const PYTHON_BIN = resolvePythonBin();

  console.log('\x1b[36m%s\x1b[0m', '═════════════════════════════════════════════════════════');
  console.log('\x1b[32m%s\x1b[0m', ' 🚀 Launching Kairon Unified Platform (Single Origin :8000)');
  console.log('\x1b[36m%s\x1b[0m', '═════════════════════════════════════════════════════════');
  console.log('\x1b[35m%s\x1b[0m', ' → Workspace URL: http://localhost:8000/dashboard');
  console.log('\x1b[35m%s\x1b[0m', ' → Sign-In Portal: http://localhost:8000/');

  let backendProcess = null;
  let frontendWatchProcess = null;
  let isShuttingDown = false;

  function startBackend() {
    if (isShuttingDown) return;
    backendProcess = spawn(
      `${PYTHON_BIN} -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload --reload-dir backend/app`,
      {
        cwd: __dirname,
        shell: true,
        stdio: 'pipe',
      },
    );

    backendProcess.stdout.on('data', (data) => {
      const line = data.toString().trim();
      if (line) console.log('\x1b[34m[Unified:8000]\x1b[0m', line);
    });

    backendProcess.stderr.on('data', (data) => {
      const line = data.toString().trim();
      if (line) console.log('\x1b[33m[Unified:8000]\x1b[0m', line);
    });

    backendProcess.on('close', (code) => {
      console.log(`[Unified:8000] Process exited with code ${code}`);
      if (!isShuttingDown) {
        setTimeout(startBackend, 1500);
      }
    });
  }

  function startFrontendWatcher() {
    if (isShuttingDown) return;
    // Omit --emptyOutDir during --watch on Windows to prevent ENOTEMPTY/EPERM folder lock errors
    frontendWatchProcess = spawn(
      'npx vite build --outDir ../backend/app/static_build --emptyOutDir=false --watch',
      {
        cwd: path.join(__dirname, 'frontend'),
        shell: true,
        stdio: 'pipe',
      },
    );

    frontendWatchProcess.stdout.on('data', (data) => {
      const line = data.toString().trim();
      if (line) console.log('\x1b[32m[Frontend Watch]\x1b[0m', line);
    });

    frontendWatchProcess.stderr.on('data', (data) => {
      const line = data.toString().trim();
      if (line) console.log('\x1b[35m[Frontend Watch]\x1b[0m', line);
    });

    frontendWatchProcess.on('close', (code) => {
      console.log(`[Frontend Watch] Exited with code ${code}`);
      if (!isShuttingDown) {
        setTimeout(startFrontendWatcher, 2000);
      }
    });
  }

  startFrontendWatcher();
  startBackend();

  function cleanup() {
    isShuttingDown = true;
    console.log('\n\x1b[31m%s\x1b[0m', 'Shutting down Kairon unified server...');
    try {
      if (backendProcess) backendProcess.kill();
    } catch {}
    try {
      if (frontendWatchProcess) frontendWatchProcess.kill();
    } catch {}
    process.exit(0);
  }

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

void main();
