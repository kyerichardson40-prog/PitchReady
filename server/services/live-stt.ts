import type { AuthUser } from '../auth.ts';
import { getDb } from '../db.ts';
import { getConfig } from '../config.ts';
import { getProviders } from '../providers/index.ts';
import { LiveStt } from '../providers/live-stt.ts';
import { siteSettings } from '../site-settings.ts';
import { ApiError } from '../http.ts';
import type { PracticeSession } from '../../lib/domain/types.ts';
import { LIMITS } from '../../lib/domain/limits.ts';
import { metered } from './metered.ts';

type Entry = {
  id:string; rate:number; next:number; bytes:number; sequence:number;
  socket:LiveStt; result:ReturnType<LiveStt['start']>; timer:ReturnType<typeof setTimeout>;
};
// One recorder per rep per server. A worker change fails closed, with no automatic second transcription.
const streams = new Map<string,Entry>();
function interrupted() {
  return new ApiError(409,'stream_interrupted','Live transcription stopped. Nothing was added. Record again with live transcription off or type your reply.');
}
function discard(uid:string, entry:Entry) {
  if (streams.get(uid)!==entry) return;
  streams.delete(uid);
  clearTimeout(entry.timer);
  entry.socket.abort();
}
export async function speechChunk(user:AuthUser,sessionId:string,meta:{idempotencyKey:string;expectedSequence:number;index:number;rate:number;action:'send'|'cancel'|'finish'},bytes:Uint8Array) {
  const uid=user.id;
  const id=sessionId+':'+meta.idempotencyKey;
  let entry=streams.get(uid);
  if (meta.action==='cancel') {
    if (entry?.id===id) discard(uid,entry);
    return {};
  }
  if (meta.index===0 && meta.action==='send' && !entry) {
    const p=getProviders();
    const key=getConfig().env.DEEPGRAM_API_KEY;
    if (!p?.stt || (p.kind!=='mock' && (!key || !p.rateCard)) || !(await siteSettings()).voiceEnabled) throw interrupted();
    const s=(await getDb().user(user.accessToken,uid).rpc<{session:PracticeSession}|null>('get_session',{session_id:sessionId}))?.session;
    if (!s || s.repId!==uid || s.status!=='active' || !s.deadlineAt || Date.parse(s.deadlineAt)<=Date.now() ||
        s.turns.length+1!==meta.expectedSequence || streams.has(uid) || streams.size>=100) throw interrupted();
    const socket=new LiveStt();
    const model=p.stt.model;
    const result=metered(p,{sessionId,operationId:'stt:'+id,operation:'stt',model,sizeHint:LIMITS.recordingMaxSeconds},
      ()=>p.kind==='mock' ? socket.startMock() : socket.start(key!,model,p.rateCard!,meta.rate));
    const current:Entry={id,rate:meta.rate,next:0,bytes:0,sequence:meta.expectedSequence,socket,result,
      timer:setTimeout(()=>discard(uid,current),40_000)};
    streams.set(uid,current);
    void result.catch(()=>discard(uid,current));
    entry=current;
  }
  if (!entry || entry.id!==id || entry.sequence!==meta.expectedSequence || meta.rate!==entry.rate || entry.next!==meta.index) throw interrupted();
  if (meta.action==='finish') {
    if (bytes.length || !entry.bytes) throw interrupted();
    entry.next=-1;
    entry.socket.finish();
    try { return {speech:await entry.result}; } catch { throw interrupted(); } finally { discard(uid,entry); }
  }
  if (!bytes.length || bytes.length%2 || entry.bytes+bytes.length>entry.rate*2*LIMITS.recordingMaxSeconds) {
    discard(uid,entry); throw interrupted();
  }
  entry.bytes+=bytes.length;
  entry.next++;
  try { entry.socket.write(bytes); } catch { discard(uid,entry); throw interrupted(); }
  return {caption:entry.socket.words.preview.slice(-400)};
}
