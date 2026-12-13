import { InterruptionGate } from './live.ts';
import { LIMITS } from '../../../lib/domain/limits.ts';

export type MicState =
  | 'not_requested' | 'requesting' | 'ready' | 'recording' | 'uploading' | 'transcribing'
  | 'resident_thinking' | 'resident_speaking' | 'permission_denied' | 'unsupported' | 'failed';

export const MIC_STATE_TEXT: Record<MicState, string> = {
  not_requested: 'Microphone not enabled yet.',
  requesting: 'Waiting for microphone permission…',
  ready: 'Ready. Tap to speak (up to 30 seconds a turn).',
  recording: 'Recording… tap again to send.',
  uploading: 'Sending your turn…',
  transcribing: 'Transcribing your turn…',
  resident_thinking: 'Thinking of a reply…',
  resident_speaking: 'The customer is speaking. Microphone paused to avoid echo.',
  permission_denied: 'Microphone permission was denied. You can keep practising with typed replies, or allow the microphone in your browser settings.',
  unsupported: 'This browser cannot record audio here. Use typed replies instead.',
  failed: 'Something went wrong with the microphone. Use typed replies or try again.',
};

/** Order matters: Safari typically supports audio/mp4, Chrome/Firefox WebM/Ogg Opus. Never assume WebM. */
const CANDIDATES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/ogg;codecs=opus', 'audio/webm'];

export function recordingSupported(): boolean {
  return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof (window as any).MediaRecorder !== 'undefined';
}

export function pickMimeType(): string | null {
  const MR = (window as any).MediaRecorder;
  if (!MR) return null;
  if (typeof MR.isTypeSupported !== 'function') return '';
  return CANDIDATES.find((m) => MR.isTypeSupported(m)) ?? null;
}

export const HANDS_FREE_RECORDING_TEXT = 'Listening… it sends when you stop talking, or tap to send now.';

/**
 * Estimates room noise from the quiet envelope instead of treating a loud room as speech.
 * A short startup buffer gives "yes" / "no" credit if the user speaks as soon as the mic
 * opens and the level then drops. Loudness alone cannot reliably tell speech from other sounds.
 */
export class SilenceDetector {
  private quietMs: number;
  constructor(fast = false) { this.quietMs = fast ? 950 : SilenceDetector.QUIET_MS; }
  private startedAt: number | null = null;
  private last: number | null = null;
  private floor: number | null = null;
  private startup: { level: number; duration: number }[] = [];
  private speechMs = 0;
  private quietSince: number | null = null;
  private sent = false;
  static readonly CALIBRATE_MS = 250;
  static readonly STARTUP_MS = 720;
  static readonly MIN_SPEECH_MS = 250;
  static readonly QUIET_MS = 1850;
  get heardSpeech() { return this.speechMs >= SilenceDetector.MIN_SPEECH_MS; }

  /** Returns true once, after speech followed by sustained quiet. */
  feed(level: number, now: number): boolean {
    if (this.sent || !Number.isFinite(level)) return false;
    this.startedAt ??= now;
    // A delayed browser timer is not evidence that a loud sample lasted the whole gap.
    const dt = this.last === null ? 80 : Math.max(0, Math.min(now - this.last, 100));
    this.last = now;
    const age = now - this.startedAt;
    this.floor = Math.min(this.floor ?? level, level);
    const threshold = Math.max(0.018, this.floor * 1.8 + 0.004);
    if (age < SilenceDetector.STARTUP_MS) {
      this.startup.push({ level, duration: dt });
      this.speechMs = this.startup.reduce((sum, frame) => sum + (frame.level >= threshold ? frame.duration : 0), 0);
      if (age < SilenceDetector.CALIBRATE_MS) return false;
    } else {
      this.startup = [];
      if (level >= threshold) this.speechMs += dt;
    }
    if (level >= threshold || !this.heardSpeech) {
      this.quietSince = null;
      return false;
    }
    this.quietSince ??= now;
    this.sent = now - this.quietSince >= this.quietMs;
    return this.sent;
  }
}

export class TurnRecorder {
  /** Local level detection only. No recording or upload while monitoring playback. */
  watchPlayback(interrupt: () => void) {
    if (!this.stream || !this.hasStream) return;
    let source: MediaStreamAudioSourceNode | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const dispose = () => { clearInterval(timer); source?.disconnect(); };
    try {
      this.audioCtx ??= new AudioContext();
      void this.audioCtx.resume().catch(dispose);
      source = this.audioCtx.createMediaStreamSource(this.stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const gate = new InterruptionGate();
      const start = performance.now();
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const power = samples.reduce((sum,x) => sum+x*x,0);
        if (gate.feed(Math.sqrt(power / samples.length),performance.now()-start)) {
          dispose();
          interrupt();
        }
      }, 32);
      return dispose;
    } catch { dispose(); }
  }

  private pcmReady=false;
  async prepareLive() {
    this.audioCtx ??= new AudioContext();
    await this.audioCtx.resume();
    if (!this.pcmReady) await this.audioCtx.audioWorklet.addModule('/pr-pcm.js');
    this.pcmReady=true;
  }
  get liveInput() {
    return this.pcmReady && this.stream && this.audioCtx?.state==='running' ? {context:this.audioCtx, stream:this.stream} : null;
  }
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private resolveStop: ((v: { blob: Blob; durationMs: number; mimeType: string } | null) => void) | null = null;
  private discard = false;
  onAutoStop: (() => void) | null = null;
  /** Hands-free: stop by itself when the speaker goes quiet. */
  autoStopOnSilence = false;
  fastReplies = false;
  private audioCtx: AudioContext | null = null;
  private meter: ReturnType<typeof setInterval> | null = null;
  private meterSource: MediaStreamAudioSourceNode | null = null;
  private detector: SilenceDetector | null = null;
  /** Whether any speech was detected in the current/last recording (hands-free only; true otherwise). */
  get heardSpeech() { return this.detector ? this.detector.heardSpeech : true; }

  private startMeter() {
    this.detector = null;
    if (!this.autoStopOnSilence || !this.stream) return;
    try {
      const AC: typeof AudioContext | undefined = (window as any).AudioContext ?? (window as any).webkitAudioContext;
      if (!AC) return;
      this.audioCtx ??= new AC();
      void this.audioCtx.resume().catch(() => {});
      const src = this.audioCtx.createMediaStreamSource(this.stream);
      this.meterSource = src;
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const det = new SilenceDetector(this.fastReplies);
      this.detector = det;
      this.meter = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
        if (det.feed(Math.sqrt(sum / buf.length), performance.now())) { this.stopMeter(); this.onAutoStop?.(); }
      }, 80);
    } catch { this.stopMeter(); this.detector = null; }
  }
  private stopMeter() {
    if (this.meter) { clearInterval(this.meter); this.meter = null; }
    this.meterSource?.disconnect();
    this.meterSource = null;
  }

  /** Must be called from a user gesture. */
  async requestPermission(): Promise<'ready' | 'permission_denied' | 'unsupported' | 'failed'> {
    if (!recordingSupported()) return 'unsupported';
    if (pickMimeType() === null) return 'unsupported';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      return 'ready';
    } catch (e: any) {
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return 'permission_denied';
      if (e?.name === 'NotFoundError' || e?.name === 'NotSupportedError') return 'unsupported';
      return 'failed';
    }
  }

  get hasStream() { return !!this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live'); }

  start() {
    if (!this.stream) throw new Error('No microphone stream');
    const mime = pickMimeType();
    this.chunks = [];
    this.discard = false;
    this.rec = mime ? new MediaRecorder(this.stream, { mimeType: mime }) : new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.onstop = () => {
      const durationMs = Date.now() - this.startedAt;
      const type = this.rec?.mimeType || mime || 'audio/webm';
      const out = this.discard ? null : { blob: new Blob(this.chunks, { type }), durationMs, mimeType: type };
      this.chunks = [];
      this.resolveStop?.(out);
      this.resolveStop = null;
    };
    this.startedAt = Date.now();
    this.rec.start();
    this.startMeter();
    this.timer = setTimeout(() => this.onAutoStop?.(), LIMITS.recordingMaxSeconds * 1000);
  }

  stop(): Promise<{ blob: Blob; durationMs: number; mimeType: string } | null> {
    if (this.timer) clearTimeout(this.timer);
    this.stopMeter();
    if (!this.rec || this.rec.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => { this.resolveStop = resolve; this.rec!.stop(); });
  }

  /** Stop without sending (e.g. page backgrounded) — prevents a half-recorded duplicate turn. */
  async cancel() { this.discard = true; await this.stop(); }

  release() {
    if (this.timer) clearTimeout(this.timer);
    this.stopMeter();
    void this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.pcmReady=false;
    try { if (this.rec && this.rec.state !== 'inactive') { this.discard = true; this.rec.stop(); } } catch { /* ignore */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.rec = null;
  }
}
