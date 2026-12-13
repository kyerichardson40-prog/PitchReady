import WebSocket from 'ws';
import { reviewSpeech } from '../../lib/ai/quality.ts';
import { ProviderError, type ProviderUsage } from './types.ts';
import type { RateCard } from './rate-card.ts';

type Result = { text:string; usage:ProviderUsage };
export class LiveTranscript {
  private segments: string[] = [];
  private partial = '';
  review = false;
  get preview() { return [...this.segments,this.partial].join(' ').trim(); }
  get final() { return this.segments.join(' ').trim(); }
  receive(message: any) {
    if (message.type !== 'Results') return;
    const alt = message.channel?.alternatives?.[0];
    if (typeof alt?.transcript !== 'string') throw Error('Missing transcript');
    this.partial = alt.transcript.trim();
    if (message.is_final === true && this.partial) {
      this.review ||= reviewSpeech(alt);
      this.segments.push(this.partial);
      this.partial = '';
    }
  }
}

/** One short, metered socket per recording. Only terminal metadata releases final speech. */
export class LiveStt {
  readonly words = new LiveTranscript();
  private socket?: WebSocket;
  private finishing = false;
  private settled = false;
  private resolve!: (result:Result) => void;
  private reject!: (error:Error) => void;
  private result = new Promise<Result>((resolve,reject) => { this.resolve=resolve; this.reject=reject; });
  private queued: Uint8Array[] = [];
  private timeout?: ReturnType<typeof setTimeout>;
  private mock=false;
  startMock() {
    this.mock=true;
    return this.result;
  }
  start(key:string, model:string, rate:RateCard, sampleRate:number) {
    if (this.settled) return this.result;
    const query = new URLSearchParams({model,encoding:'linear16',sample_rate:String(sampleRate),channels:'1',
      language:'en-GB',smart_format:'true',interim_results:'true',mip_opt_out:'true'});
    const ws = this.socket = new WebSocket('wss://api.deepgram.com/v1/listen?'+query, {
      headers:{Authorization:'Token '+key},handshakeTimeout:5000,maxPayload:1024*1024,
    });
    ws.on('error',()=>this.abort());
    ws.on('close',()=>this.abort());
    ws.on('open',()=>{ for(const bytes of this.queued) ws.send(bytes); this.queued=[]; if(this.finishing) this.closeInput(); });
    ws.on('message',data=>{
      if (this.settled) return;
      try {
        const msg=JSON.parse(data.toString());
        if (msg.type==='Error') return this.abort();
        this.words.receive(msg);
        if (msg.type!=='Metadata' || !this.finishing) return;
        if (!Number.isFinite(msg.duration) || msg.duration<=0 || this.words.preview!==this.words.final) return this.abort();
        const usage:ProviderUsage={provider:'deepgram',model,requestId:msg.request_id??null,audioSeconds:msg.duration,
          reviewRequired:this.words.review,costStatus:'reconciled',actualCostMinor:rate.sttCost(model,msg.duration)};
        this.settled=true;
        clearTimeout(this.timeout);
        this.resolve({text:this.words.final,usage});
        ws.close();
      } catch { this.abort(); }
    });
    return this.result;
  }
  write(bytes:Uint8Array) {
    if (this.settled || this.finishing) throw Error('Closed stream');
    if (this.mock) { this.words.receive({type:'Results',channel:{alternatives:[{transcript:'[mock draft]'}]}}); return; }
    if (this.socket?.readyState===WebSocket.OPEN) this.socket.send(bytes);
    else this.queued.push(bytes);
  }
  private closeInput() { this.socket?.send(JSON.stringify({type:'CloseStream'})); }
  finish() {
    this.finishing=true;
    if (this.mock) {
      this.settled=true;
      this.resolve({text:'[mock final speech]',usage:{provider:'mock',model:'mock-stt',requestId:null,costStatus:'reconciled',actualCostMinor:0}});
      return;
    }
    if(this.socket?.readyState===WebSocket.OPEN) this.closeInput();
    this.timeout=setTimeout(()=>this.abort(),8500);
  }
  abort() {
    if(this.settled) return;
    this.settled=true;
    clearTimeout(this.timeout);
    this.queued=[];
    this.reject(new ProviderError('uncertain','stt_stream_interrupted','Live transcription interrupted'));
    this.socket?.terminate();
  }
  constructor() { void this.result.catch(()=>{}); }
}
