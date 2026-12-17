import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function worker() {
  const handlers = new Map(), shown = [], stored = new Map(), opened = [];
  const self = {location: {origin: 'https://adad.example'}, addEventListener: (name, callback) => handlers.set(name, callback),
    registration: {showNotification: async (title, options) => shown.push({title, ...options})},
    clients: {matchAll: async () => [], openWindow: async url => opened.push(url), claim: async () => {}}, skipWaiting: async () => {}};
  vm.runInNewContext(fs.readFileSync(new URL('../src/adad-push-sw.js', import.meta.url), 'utf8'), {self, URL, Response, caches: {open: async () => ({put: async (key, value) => stored.set(key, value), match: async key => stored.get(key)?.clone()})}});
  const dispatch = async (name, data) => { let work; handlers.get(name)({...data, waitUntil: promise => work = promise}); await work; };
  return {dispatch, shown, opened};
}
test('push is suppressed without an active session and after logout', async () => {
  const w = worker(), payload = {id: '550e8400-e29b-41d4-a716-446655440000', recipient: 'alice', title: 'Status', body: 'Approved'};
  await w.dispatch('push', {data: {json: () => payload}}); assert.equal(w.shown.length, 0);
  await w.dispatch('message', {data: {type: 'ADAD_PUSH_SESSION', active: true, recipient: 'alice'}});
  await w.dispatch('push', {data: {json: () => payload}}); assert.equal(w.shown.length, 1);
  await w.dispatch('message', {data: {type: 'ADAD_PUSH_SESSION', active: false}});
  await w.dispatch('push', {data: {json: () => payload}}); assert.equal(w.shown.length, 1);
});
test('an old account push cannot be shown to the next account on the same browser', async () => {
  const w = worker(); await w.dispatch('message', {data: {type: 'ADAD_PUSH_SESSION', active: true, recipient: 'bob'}});
  await w.dispatch('push', {data: {json: () => ({id: 'event', recipient: 'alice', title: 'Private'})}});
  assert.equal(w.shown.length, 0);
});
test('notification clicks open a local authenticated route instead of a payload URL', async () => {
  const w = worker(), id = '550e8400-e29b-41d4-a716-446655440000';
  await w.dispatch('notificationclick', {notification: {close() {}, data: {id, url: 'https://attacker.test'}}});
  assert.equal(w.opened[0], '/?notification=' + id);
  await w.dispatch('notificationclick', {notification: {close() {}, data: {id: 'https://attacker.test'}}}); assert.equal(w.opened.length, 1);
});
