/** Interim captions are display-only. Never fall back to a browser cloud recogniser. */
export interface CaptionEngine {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{transcript:string}>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
interface EngineClass {
  new(): CaptionEngine;
  available(opts: {langs: string[]; processLocally: true}): Promise<string>;
}
export async function localEngine(host: {SpeechRecognition?: EngineClass; webkitSpeechRecognition?: EngineClass}) {
  try {
    const Engine = host.SpeechRecognition ?? host.webkitSpeechRecognition;
    if (!Engine?.available || !('processLocally' in Engine.prototype)) return null;
    return await Engine.available({langs:['en-GB'], processLocally:true}) === 'available' ? Engine : null;
  } catch { return null; }
}

export function showCaptions(Engine: EngineClass, display: (s:string) => void, unavailable: () => void) {
  let engine: CaptionEngine | undefined;
  let active = true;
  const stop = () => {
    active = false;
    if (!engine) return;
    engine.onresult = engine.onerror = engine.onend = null;
    try { engine.abort(); } catch { /* already stopped */ }
  };
  const failed = () => { if (active) { stop(); unavailable(); } };
  try {
    engine = new Engine();
    engine.processLocally = true;
    if (engine.processLocally !== true) throw Error('Local recognition unavailable');
    engine.lang = 'en-GB';
    engine.continuous = engine.interimResults = true;
    engine.onresult = e => {
      if (active) display(Array.from(e.results, r => r[0]?.transcript.trim()).filter(Boolean).join(' ').slice(-400));
    };
    engine.onerror = failed;
    engine.onend = failed;
    engine.start();
  } catch { failed(); }
  return stop;
}

/** Ignore isolated clicks and the first burst of speaker echo. */
export class InterruptionGate {
  private floor = 0.008;
  private frames = 0;
  private last = 0;
  feed(level: number, elapsed: number) {
    if (!Number.isFinite(level) || elapsed-this.last > 90) this.frames = 0;
    this.last = elapsed;
    if (elapsed < 250 || level < Math.max(0.04, this.floor*3)) {
      if (Number.isFinite(level)) this.floor = this.floor*0.85 + Math.min(level,0.1)*0.15;
      this.frames = 0;
      return false;
    }
    return ++this.frames >= 5;
  }
}
