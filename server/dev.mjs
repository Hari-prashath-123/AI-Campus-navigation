import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Start both services together, so the map does not silently lose its API.
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const children = [
  spawn(process.execPath, ['--watch', 'server/server.mjs'], { stdio: 'inherit', windowsHide: true }),
  spawn(process.execPath, [vite], { stdio: 'inherit', windowsHide: true }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
}
for (const child of children) {
  child.on('error', error => { console.error('Unable to start development service:', error.message); stop(1); });
  child.on('exit', code => { if (!stopping) { console.error(`Development service stopped (exit ${code ?? 'signal'}).`); stop(code || 1); } });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
