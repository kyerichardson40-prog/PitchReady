import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('rating comparison flags disagreement, drift, missing evidence and incomplete sheets', () => {
  const dir=mkdtempSync(join(tmpdir(),'ratings-'));
  try {
    const put = (name:string, value:unknown) => {
      const path=join(dir,name);
      writeFileSync(path,JSON.stringify(value));
      return path;
    };
    const scores={introduction:4,accuracy:3,listening:null,next_step:3,respect:5};
    const row={case:'test',revision:1,scores,model:'mock',agreement:true};
    const reference=put('reference',[row]);
    const report=(accuracy:number|null) => put('run'+accuracy,{evaluator:'mock',rows:[{...row,scores:{...scores,accuracy}}]});
    const run=(...args:string[])=>spawnSync(process.execPath,['scripts/compare-ratings.ts',...args],{encoding:'utf8'});
    assert.equal(run(reference,report(3)).status,0);
    assert.equal(run(reference,report(4)).status,0);
    assert.equal(run(reference,report(1)).status,1);
    assert.equal(run(reference,report(3),report(4)).status,1);
    assert.equal(run(reference,report(null)).status,1);
    assert.notEqual(run(put('blank',[{...row,scores:{...scores,accuracy:''}}]),report(3)).status,0);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
