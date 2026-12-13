import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseRestDb } from '../../server/db.ts';

test('live AI reads the exact session’s saved versions using the rep JWT, not the latest campaign', async (t) => {
  const db = new SupabaseRestDb('https://example.invalid', 'publishable', 'privileged');
  const pack = { name: 'Original campaign', version: 1 };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json([{
    campaign: { pack },
    scenario: { scenario_key: 'busy', allowed_ending: 'Goodbye', version: 2, title: 'Version at start',
      persona: 'Busy resident', opener: 'Hello?', objection: 'No time', goal: 'Respect time', behaviour: 'Polite', skill: 'Opening',
      unneeded_field: 'exclude from model input' },
  }]));
  const result = await db.readPracticeSnapshot('rep-token', 'rep-id', 'session-id');
  const [calledUrl, init] = fetchMock.mock.calls[0]!.arguments as unknown as [string, RequestInit];
  const url = new URL(calledUrl);
  assert.equal(url.pathname, '/rest/v1/sessions');
  assert.equal(url.searchParams.get('id'), 'eq.session-id');
  assert.equal(url.searchParams.get('rep_id'), 'eq.rep-id');
  assert.match(url.searchParams.get('select') ?? '', /scenario:scenario_versions\(/);
  const headers = new Headers(init.headers);
  assert.equal(headers.get('authorization'), 'Bearer rep-token');
  assert.equal(headers.get('apikey'), 'publishable');
  assert.equal(headers.get('accept-profile'), 'public');
  assert.deepEqual(result?.campaign, pack);
  assert.equal(result?.scenario.key, 'busy');
  assert.equal(result?.scenario.version, 2);
  assert.equal(result?.scenario.allowedEnding, 'Goodbye');
  assert.ok(!('unneeded_field' in (result?.scenario ?? {})));
  fetchMock.mock.mockImplementation(async () => Response.json([]));
  assert.equal(await db.readPracticeSnapshot('rep-token', 'rep-id', 'not-owned'), null);
});
