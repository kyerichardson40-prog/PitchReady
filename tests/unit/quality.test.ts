import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customerState, clearStop, needsVerification, reviewSpeech } from '../../lib/ai/quality.ts';

test('uncertain material terms are held before scoring', () => {
  for (const word of ['not',"don't",'£15','monthly','five','Tuesday']) {
    assert.ok(reviewSpeech({confidence:0.98,words:[{word,confidence:0.65}]}));
    assert.ok(!reviewSpeech({confidence:0.98,words:[{word,confidence:0.98}]}));
  }
  assert.ok(reviewSpeech({confidence:0.4}));
  assert.ok(!reviewSpeech({words:[{word:'hello',confidence:0.7}]}));
});

test('customer retains style and reacts to pressure while respecting boundaries', () => {
  const turns = [{speaker:'resident',text:'What does that cost?'},{speaker:'rep',text:'Sign now!'}];
  const state = customerState('session', [...turns,...turns]);
  assert.equal(state.style, customerState('session',[]).style);
  assert.equal(state.lastQuestion,turns[0]!.text);
  assert.equal(state.patience,'low');
  assert.equal(state.trust,'guarded');
  assert.ok(clearStop('No. Please leave.'));
  assert.ok(!clearStop('Please leave a leaflet.'));
  assert.ok(needsVerification([{speaker:'rep',text:'It’s £10.'}],[]));
  assert.ok(!needsVerification(turns.slice(0,1),[]));
  assert.ok(needsVerification(turns,[{}]));
});
