const { spawn } = require('child_process');
const path = require('path');

console.log('\x1b[36m%s\x1b[0m', '═════════════════════════════════════════════════════════');
console.log('\x1b[32m%s\x1b[0m', ' 🚀 Launching Kairon Platform (Backend + Frontend)');
console.log('\x1b[36m%s\x1b[0m', '═════════════════════════════════════════════════════════');

let backendProcess = null;
let frontendProcess = null;
let isShuttingDown = false;

function startBackend() {
  if (isShuttingDown) return;
  backendProcess = spawn('python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload --reload-dir backend/app', {
    cwd: __dirname,
    shell: true,
    stdio: 'pipe'
  });

  backendProcess.stdout.on('data', (data) => {
    const line = data.toString().trim();
    if (line) console.log('\x1b[34m[Backend]\x1b[0m', line);
  });

  backendProcess.stderr.on('data', (data) => {
    const line = data.toString().trim();
    if (line) console.log('\x1b[33m[Backend]\x1b[0m', line);
  });

  backendProcess.on('close', (code) => {
    console.log(`[Backend] Process exited with code ${code}`);
    if (!isShuttingDown) {
      console.log('[Backend] Auto-respawning backend in 1.5s...');
      setTimeout(startBackend, 1500);
    }
  });
}

function startFrontend() {
  if (isShuttingDown) return;
  frontendProcess = spawn('npm run dev', {
    cwd: path.join(__dirname, 'frontend'),
    shell: true,
    stdio: 'pipe'
  });

  frontendProcess.stdout.on('data', (data) => {
    const line = data.toString().trim();
    if (line) console.log('\x1b[32m[Frontend]\x1b[0m', line);
  });

  frontendProcess.stderr.on('data', (data) => {
    const line = data.toString().trim();
    if (line) console.log('\x1b[35m[Frontend]\x1b[0m', line);
  });

  frontendProcess.on('close', (code) => {
    console.log(`[Frontend] Process exited with code ${code}`);
    if (!isShuttingDown) {
      console.log('[Frontend] Auto-respawning frontend in 1.5s...');
      setTimeout(startFrontend, 1500);
    }
  });
}

startBackend();
startFrontend();

function cleanup() {
  isShuttingDown = true;
  console.log('\n\x1b[31m%s\x1b[0m', 'Shutting down Kairon servers...');
  try { if (backendProcess) backendProcess.kill(); } catch {}
  try { if (frontendProcess) frontendProcess.kill(); } catch {}
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
