import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiveTranscript, LiveStt } from '../../server/providers/live-stt.ts';

test('live speech replaces interim guesses, preserves final segments and flags uncertain prices',()=>{
  const t=new LiveTranscript();
  const send=(transcript:string,is_final:boolean,confidence=1)=>t.receive({type:'Results',is_final,channel:{alternatives:[{transcript,confidence}]}});
  send('It is free',false,0.2);
  assert.equal(t.final,'');
  send('It costs',true);
  send('ten',false);
  assert.equal(t.preview,'It costs ten');
  assert.equal(t.review,false);
  t.receive({type:'Results',is_final:true,channel:{alternatives:[{transcript:'£20.',confidence:0.98,words:[{word:'20',confidence:0.6}]}]}});
  assert.equal(t.final,'It costs £20.');
  assert.equal(t.review,true);
});
test('cancelled live speech never yields a transcript',async()=>{
  const s=new LiveStt();
  const result=s.startMock();
  s.write(new Uint8Array(50));
  s.abort();
  await assert.rejects(result,/interrupted/);
  assert.throws(()=>s.write(new Uint8Array(2)));
});
