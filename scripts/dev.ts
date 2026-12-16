// Development: rebuilds the web app when a file changes and restarts the server when server code changes.
//   npm run dev
// Open the address the server prints. The browser needs a reload after a change (there is no hot reload).

import { spawn, type ChildProcess } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const children: ChildProcess[] = [];

function run(label: string, args: string[]): void {
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const tag = `[${label}] `;
  const pipe = (stream: NodeJS.ReadableStream, out: NodeJS.WriteStream) =>
    stream.on('data', (d: Buffer) => {
      for (const line of d.toString().split('\n')) if (line.trim()) out.write(`${tag}${line}\n`);
    });
  pipe(child.stdout as NodeJS.ReadableStream, process.stdout);
  pipe(child.stderr as NodeJS.ReadableStream, process.stderr);
  child.on('exit', (code) => {
    if (code) console.error(`${tag}stopped with code ${code}`);
  });
  children.push(child);
}

run('web', ['scripts/build.ts', '--watch']);
run('server', ['--watch', '--watch-path=server', '--watch-path=shared', '--env-file-if-exists=.env', 'server/index.ts']);

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
