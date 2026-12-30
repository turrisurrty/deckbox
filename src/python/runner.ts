export type Line = { kind: 'out' | 'err' | 'sys'; text: string };
const TIMEOUT_MS = 15_000;

/** One fresh worker per run; a spare is pre-loaded so the next run starts quickly. */
export class PythonRunner {
  private worker!: Worker;
  private ready = false;
  private timer?: number;
  private pending?: string;
  private running = false;

  constructor(private print: (l: Line) => void, private state: (s: 'loading' | 'ready' | 'running') => void) {
    this.spawn();
  }

  private spawn() {
    this.ready = false;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.state('loading');
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'ready') { this.ready = true; this.pending !== undefined ? this.start() : this.state('ready'); }
      else if (data.type === 'out' || data.type === 'err') this.print({ kind: data.type, text: data.text });
      else if (data.type === 'done') this.reset('[finished]');
      else if (data.type === 'fatal') this.print({ kind: 'err', text: `Python failed to start: ${data.text}\n` });
    };
    this.worker.onerror = (e) => this.print({ kind: 'err', text: `Sandbox error: ${e.message}\n` });
  }

  run(code: string) {
    if (this.running) return;
    this.running = true;
    this.pending = code;
    this.state('running');
    if (this.ready) this.start();
  }

  private start() {
    const code = this.pending!;
    this.pending = undefined;
    this.state('running');
    this.timer = window.setTimeout(() => this.reset(`[killed: ${TIMEOUT_MS / 1000}s time limit]`), TIMEOUT_MS);
    this.worker.postMessage({ code });
  }

  stop() { if (this.running) this.reset('[stopped]'); }

  private reset(message: string) {
    window.clearTimeout(this.timer);
    this.worker.terminate();
    this.running = false;
    this.pending = undefined;
    this.print({ kind: 'sys', text: `\n${message}\n` });
    this.spawn();
  }

  dispose() { window.clearTimeout(this.timer); this.worker.terminate(); }
}
