const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function resolvePython() {
  const root = path.resolve(__dirname, '..');
  const winVenv = path.join(root, '.venv', 'Scripts', 'python.exe');
  const posixVenv = path.join(root, '.venv', 'bin', 'python');
  if (fs.existsSync(winVenv)) return winVenv;
  if (fs.existsSync(posixVenv)) return posixVenv;
  return process.platform === 'win32' ? 'py' : 'python3';
}

const args = process.argv.slice(2);
const pyBin = resolvePython();
const finalArgs = pyBin === 'py' ? ['-3.14', ...args] : args;

const res = spawnSync(pyBin, finalArgs, {
  stdio: 'inherit',
  cwd: path.resolve(__dirname, '..'),
});

process.exit(res.status ?? 1);
