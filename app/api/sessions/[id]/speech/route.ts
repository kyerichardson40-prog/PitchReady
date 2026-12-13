import { z } from 'zod';
import { authed, uuidParam } from '../../../../../server/guard.ts';
import { ApiError } from '../../../../../server/http.ts';
import { audioTurnMeta } from '../../../../../lib/domain/schemas.ts';
import { speechChunk } from '../../../../../server/services/live-stt.ts';
import { respond } from '../../../../../server/services/turn-stream.ts';
import { submitTurn } from '../../../../../server/services/practice.ts';
import { scheduleRequestedEvaluation } from '../../../../../server/services/evaluation-after-response.ts';

const schema=audioTurnMeta.extend({
  action:z.enum(['send','finish','cancel']),index:z.coerce.number().int().min(0).max(100),
  rate:z.coerce.number().int().min(8000).max(96000),
});
export const POST=authed(async(req,{user,params})=>{
  const id=uuidParam(params.id);
  const parsed=schema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  const size=Number(req.headers.get('content-length')??0);
  if (!parsed.success || size>256000 || size<0 || !Number.isInteger(size) || (parsed.data.action==='send' ? !size : size!==0))
    throw new ApiError(400,'invalid_input','Invalid audio packet.');
  const result=await speechChunk(user,id,parsed.data,size ? new Uint8Array(await req.arrayBuffer()) : new Uint8Array());
  if (!result.speech) return result;
  const {expectedSequence,idempotencyKey}=parsed.data;
  const schedule=scheduleRequestedEvaluation(req);
  return respond(req,events=>submitTurn(user,id,{kind:'live',speech:result.speech!,expectedSequence,idempotencyKey},events,schedule));
},{rate:{name:'speech',perMinute:160}});
