/**
 * Offscreen bridge forwarding JS execution requests from the service worker
 * into the sandboxed iframe.
 */

const iframe = document.getElementById('sandbox');
const pending = new Map();

const iframeReady = new Promise((resolve) => {
  if (iframe.contentWindow && iframe.contentDocument?.readyState === 'complete') {
    resolve();
  } else {
    iframe.addEventListener('load', () => resolve(), { once: true });
  }
});

window.addEventListener('message', (event) => {
  const { requestId, result } = event.data || {};
  if (!requestId || !pending.has(requestId)) return;
  const { resolve } = pending.get(requestId);
  pending.delete(requestId);
  resolve(result);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen' || msg.type !== 'EXEC_JS') {
    return false;
  }

  (async () => {
    await iframeReady;
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = await new Promise((resolve) => {
      pending.set(requestId, { resolve });
      iframe.contentWindow.postMessage({ requestId, code: msg.code, stdin: msg.stdin }, '*');
      setTimeout(() => {
        if (pending.has(requestId)) {
          pending.delete(requestId);
          resolve({
            status: 'TLE',
            stdout: '',
            stderr: 'Sandbox bridge timed out',
            timeMs: 3500,
            exitCode: 124
          });
        }
      }, 3600);
    });
    sendResponse({ ok: true, result });
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });

  return true;
});
