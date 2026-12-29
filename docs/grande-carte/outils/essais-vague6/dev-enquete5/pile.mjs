import { Worker } from 'node:worker_threads';
new Worker(`const { Session } = require('node:inspector'); const s = new Session(); s.connectToMainThread(); let n = 0;
s.on('Debugger.paused', (m) => { n++; require('node:fs').writeSync(1, '\\nPILE ' + m.params.callFrames.slice(0, 14).map((f) => f.functionName + ':' + f.location.lineNumber).join(' < ') + '\\n'); s.post('Debugger.resume'); if (n === 6) process.kill(process.pid, 'SIGKILL'); });
s.post('Debugger.enable'); setTimeout(() => setInterval(() => s.post('Debugger.pause'), 400), 14000);`, { eval: true }).unref();
await import('./six-h.mjs');
