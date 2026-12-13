import { callStream } from '../repo/api-repo.ts';
import { RepoError, type TurnEvents } from '../repo/types.ts';

export class SpeechUpload {
  private node:AudioWorkletNode;
  private source:MediaStreamAudioSourceNode;
  private chain=Promise.resolve();
  private stopped=false;
  private failed=false;
  private index=0;
  private samples=0;
  private endpoint:string;
  private drained!:()=>void;
  private done=new Promise<void>(resolve=>{this.drained=resolve;});
  readonly key:string;

  constructor(context:AudioContext,stream:MediaStream,id:string,key:string,sequence:number,caption:(text:string)=>void) {
    this.key=key;
    this.endpoint='/api/sessions/'+encodeURIComponent(id)+'/speech?'+new URLSearchParams({
      rate:String(context.sampleRate),idempotencyKey:key,expectedSequence:String(sequence),
    });
    this.node=new AudioWorkletNode(context,'pitchready-pcm');
    this.source=context.createMediaStreamSource(stream);
    this.node.port.onmessage=({data}:MessageEvent<Int16Array|null>)=>{
      if (!data) { this.drained(); return; }
      const pcm=data.slice(0,Math.max(0,30*context.sampleRate-this.samples));
      if (!pcm.length || this.stopped || this.failed) return;
      this.samples+=pcm.length;
      this.chain=this.chain.then(async()=>{
        if (this.stopped || this.failed) return;
        const res=await fetch(this.url('send'),{method:'POST',body:pcm.buffer,signal:AbortSignal.timeout(7500)});
        if (!res.ok) throw Error('Packet declined');
        this.index++;
        const result=await res.json();
        if (!this.stopped && result.caption) caption(result.caption);
      }).catch(()=>{this.failed=true;});
    };
    this.source.connect(this.node);
    this.node.connect(context.destination);
  }
  private url(action:string) { return this.endpoint+'&action='+action+'&index='+this.index; }
  private disconnect() {
    this.node.port.onmessage=null;
    this.node.port.close();
    this.source.disconnect();
    this.node.disconnect();
  }
  cancel() {
    if (this.stopped) return;
    this.stopped=true;
    this.drained();
    this.disconnect();
    void this.chain.then(()=>fetch(this.url('cancel'),{method:'POST',keepalive:true})).catch(()=>{});
  }
  async finish(events:TurnEvents) {
    this.node.port.postMessage('flush');
    const timer=setTimeout(()=>{this.failed=true;this.drained();},1200);
    await this.done;
    clearTimeout(timer);
    await this.chain;
    if (this.failed || this.stopped || !this.index) {
      this.cancel();
      throw new RepoError('stream_interrupted','Live transcription stopped. Nothing was added. Please repeat or type your reply.');
    }
    this.stopped=true;
    this.disconnect();
    return callStream(this.url('finish'),{method:'POST'},events);
  }
}
