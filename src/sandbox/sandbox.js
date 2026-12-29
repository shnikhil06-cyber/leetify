/**
 * MV3 Sandboxed JavaScript Runner with Competitive Programming Node.js shims.
 * Executes inside a Web Worker with a strict timeout so infinite loops can be terminated.
 */

const TIMEOUT_MS = 3000;

function runInWorker(code, stdin) {
  return new Promise((resolve) => {
    const workerSource = `
      self.onmessage = function(ev) {
        const { code, stdin } = ev.data;
        const stdoutChunks = [];
        const stderrChunks = [];
        const lines = String(stdin || '').replace(/\\r\\n/g, '\\n').split('\\n');
        let lineCursor = 0;

        const readline = () => {
          if (lineCursor < lines.length) return lines[lineCursor++];
          return undefined;
        };

        const formatArg = (v) => {
          if (typeof v === 'string') return v;
          try { return JSON.stringify(v); } catch { return String(v); }
        };

        const consoleShim = {
          log: (...args) => stdoutChunks.push(args.map(formatArg).join(' ') + '\\n'),
          info: (...args) => stdoutChunks.push(args.map(formatArg).join(' ') + '\\n'),
          warn: (...args) => stderrChunks.push(args.map(formatArg).join(' ') + '\\n'),
          error: (...args) => stderrChunks.push(args.map(formatArg).join(' ') + '\\n')
        };

        const fsShim = {
          readFileSync: (fd, enc) => {
            if (fd === 0 || fd === '/dev/stdin') {
              return enc ? String(stdin || '') : { toString: () => String(stdin || '') };
            }
            throw new Error('Unsupported fs.readFileSync path in browser sandbox: ' + fd);
          }
        };

        const processShim = {
          stdin: {
            read: () => String(stdin || '')
          },
          stdout: {
            write: (chunk) => { stdoutChunks.push(String(chunk)); return true; }
          },
          stderr: {
            write: (chunk) => { stderrChunks.push(String(chunk)); return true; }
          },
          exit: () => {}
        };

        const requireShim = (name) => {
          if (name === 'fs' || name === 'node:fs') return fsShim;
          throw new Error('Module "' + name + '" is not available in browser JS sandbox.');
        };

        const start = performance.now();
        try {
          const fn = new Function('require', 'process', 'console', 'readline', code);
          fn(requireShim, processShim, consoleShim, readline);
          const timeMs = Math.max(1, Math.round(performance.now() - start));
          self.postMessage({
            status: 'OK',
            stdout: stdoutChunks.join(''),
            stderr: stderrChunks.join(''),
            timeMs,
            exitCode: 0
          });
        } catch (err) {
          const timeMs = Math.max(1, Math.round(performance.now() - start));
          self.postMessage({
            status: 'RTE',
            stdout: stdoutChunks.join(''),
            stderr: (err && (err.stack || err.message)) ? String(err.stack || err.message) : String(err),
            timeMs,
            exitCode: 1
          });
        }
      };
    `;

    let worker;
    let settled = false;
    let blobUrl;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (worker) worker.terminate();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      resolve(payload);
    };

    const timer = setTimeout(() => {
      finish({
        status: 'TLE',
        stdout: '',
        stderr: `Execution timed out after ${TIMEOUT_MS} ms`,
        timeMs: TIMEOUT_MS,
        exitCode: 124
      });
    }, TIMEOUT_MS);

    try {
      const blob = new Blob([workerSource], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = (ev) => finish(ev.data);
      worker.onerror = (err) =>
        finish({
          status: 'RTE',
          stdout: '',
          stderr: err.message || 'Worker syntax/runtime error',
          timeMs: 0,
          exitCode: 1
        });
      worker.postMessage({ code, stdin });
    } catch (err) {
      finish({
        status: 'RTE',
        stdout: '',
        stderr: err.message || String(err),
        timeMs: 0,
        exitCode: 1
      });
    }
  });
}

window.addEventListener('message', async (event) => {
  const { requestId, code, stdin } = event.data || {};
  if (!requestId) return;
  const result = await runInWorker(code, stdin);
  event.source.postMessage({ requestId, result }, event.origin === 'null' ? '*' : event.origin);
});
