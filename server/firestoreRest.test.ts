import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFirestoreDocument, fromFirestoreValue, toFirestoreValue } from './firestoreRest';

test('toFirestoreValue and fromFirestoreValue round-trip nested objects, arrays, and numbers', () => {
  const original = {
    name: 'Global Persona',
    temperature: 0.25,
    version: 3,
    enabled: true,
    tags: ['BD9', 'J45'],
    emptyHistory: [],
    nested: { fit: 'Standard', count: 12 },
    empty: null,
  };

  const encoded = toFirestoreValue(original);
  const decoded = fromFirestoreValue(encoded);
  assert.deepEqual(decoded, original);
});

test('decodeFirestoreDocument extracts document ID and decoded fields', () => {
  const decoded = decodeFirestoreDocument<{ clientName: string; version: number }>({
    name: 'projects/test/databases/db/documents/deals/deal-42',
    fields: {
      clientName: { stringValue: 'Helios Manufacturing' },
      version: { integerValue: '2' },
    },
  });

  assert.equal(decoded.id, 'deal-42');
  assert.equal(decoded.clientName, 'Helios Manufacturing');
  assert.equal(decoded.version, 2);
});
