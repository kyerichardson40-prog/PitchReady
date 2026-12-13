// Capture mono PCM without playing the microphone through the speakers.
class PitchReadyPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(Math.ceil(sampleRate / 2));
    this.used = 0;
    this.done = false;
    this.port.onmessage = () => {
      this.done = true;
      this.flush();
      this.port.postMessage(null);
    };
  }
  flush() {
    if (this.used) this.port.postMessage(this.buffer.slice(0,this.used));
    this.used = 0;
  }
  process(inputs) {
    if (this.done) return false;
    const channel = inputs[0]?.[0];
    if (channel) for (const v of channel) {
      this.buffer[this.used++] = Math.max(-32768,Math.min(32767,Math.round(v*32768)));
      if (this.used === this.buffer.length) this.flush();
    }
    return true;
  }
}
registerProcessor('pitchready-pcm',PitchReadyPCM);
