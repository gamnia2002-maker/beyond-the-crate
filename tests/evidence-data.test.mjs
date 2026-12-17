import assert from 'node:assert/strict';
import { test } from 'node:test';
import { data } from './site.mjs';
import { forbidden, simplified } from './evidence-forbidden.mjs';

test('generated evidence JSON contains only approved, Traditional Chinese or English copy', () => {
  const evidence = data('evidence');
  // F.1 requires this schema key. Scan everything else, including its value.
  const serialized = JSON.stringify(evidence, (key, value) => key === 'defaultStatus' ? undefined : value);
  assert.doesNotMatch(serialized, forbidden);
  assert.doesNotMatch(serialized, simplified);
  assert.equal(evidence.checklist.length, 13);
  evidence.checklist.forEach(item => {
    assert.equal(item.defaultStatus, 'pending');
    assert.doesNotMatch(item.defaultStatus, forbidden);
  });
});
