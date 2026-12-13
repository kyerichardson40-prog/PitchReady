import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InterruptionGate, localEngine, showCaptions, type CaptionEngine } from '../../src/client/voice/live.ts';

test('interruption needs sustained sound after the echo guard', () => {
  const gate = new InterruptionGate();
  for(let i=0;i<8;i++) assert.equal(gate.feed(0.2,i*32),false);
  for(let i=8;i<24;i++) assert.equal(gate.feed(i===19?0.3:0.01,i*32),false);
  for(let i=24;i<28;i++) assert.equal(gate.feed(0.3,i*32),false);
  assert.equal(gate.feed(0.3,1200),false);
  for(let i=1;i<5;i++) assert.equal(gate.feed(0.3,1200+i*32),i===4);
});

test('caption recognition is local only and ignores events after cleanup',async () => {
  let active!: CaptionEngine;
  class Engine implements CaptionEngine {
    static async available() { return 'available'; }
    get processLocally(){return true;}
    set processLocally(v:boolean){assert.equal(v,true);}
    lang=''; continuous=false; interimResults=false;
    onresult=null; onerror=null; onend=null;
    start(){active=this;}
    abort(){}
  }
  assert.equal(await localEngine({}),null);
  assert.equal(await localEngine({SpeechRecognition:Engine}),Engine);
  const seen:string[]=[];
  const stop=showCaptions(Engine,text => seen.push(text),()=>assert.fail());
  const result=active.onresult!;
  result({results:[[{transcript:'Hello'}],[{transcript:'there'}]]});
  stop();
  result({results:[[{transcript:'late'}]]});
  assert.deepEqual(seen,['Hello there']);
  Engine.available=async ()=>'downloadable';
  assert.equal(await localEngine({SpeechRecognition:Engine}),null);
});
