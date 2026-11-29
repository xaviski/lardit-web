import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./Code.gs', import.meta.url), 'utf8');

function fixture() {
  const properties = new Map();
  let lockHeld = false;
  let lockAvailable = true;
  const scope = {
    HtmlService: {
      createHtmlOutput: text => ({ text }),
      createTemplateFromFile: name => ({
        evaluate() {
          const output = {
            name, origin: this.parentOrigin, channel: this.channel,
            setTitle(value) { this.title = value; return this; },
            addMetaTag(key, value) { this[key] = value; return this; },
            setXFrameOptionsMode(value) { this.mode = value; return this; },
          };
          return output;
        },
      }),
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    },
    LockService: {
      getScriptLock: () => ({
        tryLock() { lockHeld = lockAvailable; return lockHeld; },
        hasLock: () => lockHeld,
        releaseLock() { lockHeld = false; },
      }),
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperties() {
        assert.ok(lockHeld);
        return Object.fromEntries(properties);
      },
      setProperty(key, value) {
        assert.ok(lockHeld);
        properties.set(key, value);
      },
    }) },
  };
  runInNewContext(source, scope);

  return {
    properties,
    post: payload => JSON.parse(JSON.stringify(scope.submitOrReadVote(payload))),
    doGet: parameter => scope.doGet({ parameter }),
    block: () => { lockAvailable = false; },
    isLocked: () => lockHeld,
  };
}

test('desa el primer vot del navegador i retorna només el resultat agregat', () => {
  const { properties, post, isLocked } = fixture();
  const first = randomUUID();
  const second = randomUUID();

  properties.set('unrelated-setting', '100');
  assert.deepEqual(post({ voterId: first }), { error: 'unknown_voter' });
  assert.deepEqual(post({ voterId: first, amount: 3000 }), { count: 1, average: 3000 });
  assert.deepEqual(post({ voterId: second, amount: 4001 }), { count: 2, average: 3500.5 });
  assert.deepEqual(post({ voterId: first.toUpperCase(), amount: 9999 }), { count: 2, average: 3500.5 });
  assert.deepEqual(post({ voterId: first }), { count: 2, average: 3500.5 });
  assert.equal(properties.size, 3);
  assert.equal(isLocked(), false);
});

test('valida les dades i respecta el bloqueig abans d’escriure', () => {
  const { properties, post, block, isLocked } = fixture();
  const voterId = randomUUID();
  for (const amount of [null, 0, -1, 2000.5, '2000', 100001]) {
    assert.deepEqual(post({ voterId, amount }), { error: 'invalid_vote' });
  }
  assert.deepEqual(post({ voterId: 'a', amount: 2500 }), { error: 'invalid_vote' });

  block();
  assert.deepEqual(post({ voterId, amount: 3000 }), { error: 'unavailable' });
  assert.equal(isLocked(), false);
  assert.equal(properties.size, 0);
});

test('el pont només es crea amb domini permès i un canal vàlid', () => {
  const { doGet } = fixture();
  const channel = randomUUID();
  const output = doGet({ origin: 'https://lardit.cat', channel });
  assert.equal(output.mode, 'ALLOWALL');
  assert.equal(output.name, 'Enquesta');
  assert.equal(output.origin, 'https://lardit.cat');
  assert.equal(output.channel, channel);
  assert.equal(doGet({ origin: 'https://www.lardit.cat', channel }).mode, 'ALLOWALL');
  assert.equal(doGet({ origin: 'https://lardit.cat.fake.example', channel }).mode, undefined);
  assert.equal(doGet({ origin: 'https://lardit.cat', channel: 'canal-incorrecte' }).mode, undefined);
});
