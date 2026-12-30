// Python sandbox. Runs in its own Web Worker: no DOM, no Tauri IPC, no host filesystem.
// Pyodide's filesystem is in memory and vanishes when the worker is terminated.
import { loadPyodide } from 'pyodide';

const send = self.postMessage.bind(self);
const MAX_OUTPUT = 200_000;
let written = 0;

function writer(stream: 'out' | 'err') {
  const decoder = new TextDecoder();
  return {
    write(buf: Uint8Array) {
      if (written < MAX_OUTPUT) {
        const text = decoder.decode(buf, { stream: true });
        written += text.length;
        send({ type: stream, text });
        if (written >= MAX_OUTPUT) send({ type: 'err', text: '\n[output truncated]\n' });
      }
      return buf.length;
    },
  };
}

// Remove every route out of the worker before any user code runs.
function lockDown() {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource',
    'indexedDB', 'caches', 'BroadcastChannel', 'importScripts', 'Worker', 'SharedWorker',
    'RTCPeerConnection', 'navigator', 'postMessage'];
  for (const name of names) {
    for (let o: any = self; o; o = Object.getPrototypeOf(o)) {
      if (Object.prototype.hasOwnProperty.call(o, name)) delete o[name];
    }
    Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false });
  }
  // No building JavaScript from strings (blocks run_js and x.constructor.constructor).
  const blocked = function () { throw new Error('JavaScript evaluation is disabled'); };
  const protos = [Function.prototype, Object.getPrototypeOf(async () => {}),
    Object.getPrototypeOf(function* () {}), Object.getPrototypeOf(async function* () {})];
  for (const p of protos) Object.defineProperty(p, 'constructor', { value: blocked, writable: false, configurable: false });
  blocked.prototype = Function.prototype;
  Object.defineProperty(self, 'Function', { value: blocked, writable: false, configurable: false });
  Object.defineProperty(self, 'eval', { value: blocked, writable: false, configurable: false });
}

const ready = (async () => {
  // jsglobals: Python's `import js` sees only this empty object.
  const py = await loadPyodide({ indexURL: new URL('/pyodide/', self.location.origin).href, jsglobals: {} });
  py.setStdout(writer('out'));
  py.setStderr(writer('err'));
  py.setStdin({ error: true });
  lockDown();
  send({ type: 'ready' });
  return py;
})();
ready.catch((e) => send({ type: 'fatal', text: String(e) }));

self.onmessage = async (e: MessageEvent<{ code: string }>) => {
  const py = await ready;
  try {
    await py.runPythonAsync(e.data.code);
  } catch (err) {
    send({ type: 'err', text: String((err as Error).message ?? err) });
  } finally {
    try { py.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()', { globals: py.toPy({}) }); } catch { /* user code broke stdio */ }
    send({ type: 'done' });
  }
};
