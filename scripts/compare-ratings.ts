/** Compare independent 1–5 ratings with repeat calibration runs without calling a provider. */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { DIMENSION_KEYS } from '../lib/domain/types.ts';

const rating = z.number().int().min(1).max(5).nullable();
const scores = z.object({ introduction:rating, accuracy:rating, listening:rating, next_step:rating, respect:rating }).strict();
const key = z.object({case:z.string().min(1),revision:z.number().int().positive()});
const human = z.array(key.extend({scores})).nonempty();
const report = z.object({evaluator:z.string(),rows:z.array(key.extend({
  scores:scores.nullable(), agreement:z.boolean(), model:z.string(),
})).nonempty()});
function index<T extends {case:string;revision:number}>(rows:T[]) {
  const map = new Map(rows.map(r=>[JSON.stringify([r.case,r.revision]),r]));
  if (map.size !== rows.length) throw Error('Duplicate case and revision');
  return map;
}
const [file,...runs]=process.argv.slice(2);
if(!file || !runs.length) throw Error('Supply completed ratings JSON followed by one or more calibration report paths');
const read = (path:string) => JSON.parse(readFileSync(path,'utf8'));
const expected = index(human.parse(read(file)));
const reports = runs.map(path=>report.parse(read(path)));
const models = new Set(reports.flatMap(r=>r.rows.filter(x=>x.scores).map(x=>r.evaluator+'/'+x.model)));
if(models.size!==1) throw Error('Use reports from a single evaluator and model');
const results=reports.map(r=>index(r.rows));
if(results.some(r=>r.size!==expected.size || [...expected.keys()].some(k=>!r.has(k)))) throw Error('Cases or revisions differ');
let failed=0;
for(const report of reports) failed+=report.rows.filter(r=>!r.agreement || !r.scores).length;
console.log([...models][0], expected.size,'cases per run,',runs.length,'runs,',failed,'failed fixture checks');
const metrics = DIMENSION_KEYS.map(skill=>{
  let exact=0, missing=0, observationMismatch=0, largeErrors=0, unstable=0;
  for(const [id,reference] of expected) {
    const values=results.map(run=>run.get(id)!.scores?.[skill]);
    const target=reference.scores[skill];
    if(new Set(values).size>1) unstable++;
    for(const v of values) {
      if(v===undefined) missing++;
      else if(v===target) exact++;
      else if(v===null || target===null) observationMismatch++;
      else if(Math.abs(v-target)>1) largeErrors++;
    }
  }
  return {skill,exact,missing,observationMismatch,largeErrors,unstable};
});
console.table(metrics);
if(failed || metrics.some(m=>m.missing || m.observationMismatch || m.largeErrors || m.unstable)) process.exitCode=1;
