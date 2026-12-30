import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocalStore } from '../src/services/localStore.ts'

function fixture() {
  const disk = new Map()
  const fail = { get: false, set: false, remove: new Set() }
  const removed = []
  const store = createLocalStore({
    get(key) { if (fail.get) throw Error('blocked'); return disk.get(key) },
    set(key, value) { if (fail.set) throw Error('quota'); disk.set(key, value) },
    remove(key) { removed.push(key); if (fail.remove.has(key)) throw Error('blocked'); disk.delete(key) },
  })
  return { disk, fail, removed, store }
}

test('writes preserve falsy values and subsequent external changes are read', () => {
  const { store, disk } = fixture()
  assert.equal(store.write('flag', false), true)
  assert.equal(store.read('flag', true), false)
  disk.set('flag', true)
  assert.equal(store.read('flag', false), true)
  assert.equal(store.getIssue(), null)
})

test('quota failure keeps the current result in memory without claiming persistence', () => {
  const { store, disk, fail } = fixture()
  fail.set = true
  assert.equal(store.write('task', { title: 'new task' }), false)
  assert.deepEqual(store.read('task', null), { title: 'new task' })
  assert.equal(disk.has('task'), false)
  assert.equal(store.getIssue(), 'temporary')
  fail.set = false
  assert.equal(store.write('task', { title: 'updated task' }), true)
  assert.deepEqual(disk.get('task'), { title: 'updated task' })
  assert.equal(store.getIssue(), null)
})

test('failed read cannot turn an unknown durable history into an empty persisted history', () => {
  const { store, disk, fail } = fixture()
  disk.set('history', ['old record'])
  fail.get = true
  assert.deepEqual(store.read('history', []), [])
  fail.get = false
  assert.equal(store.write('history', []), false)
  assert.deepEqual(disk.get('history'), ['old record'])
  assert.equal(store.getIssue(), 'temporary')
})

test('partial deletion attempts every key and hides old values only for this runtime', () => {
  const { store, disk, fail, removed } = fixture()
  disk.set('a', ['old']); disk.set('b', ['other'])
  fail.remove.add('a')
  assert.equal(store.removeMany(['a', 'b']), false)
  assert.deepEqual(removed, ['a', 'b'])
  assert.deepEqual(store.read('a', []), [])
  assert.deepEqual(disk.get('a'), ['old'])
  assert.equal(disk.has('b'), false)
  assert.equal(store.getIssue(), 'clear_failed')
  // A routine purge cannot hide the failed deletion by writing an empty result.
  assert.equal(store.write('a', []), false)
  assert.equal(store.getIssue(), 'clear_failed')
  fail.remove.clear()
  assert.equal(store.removeMany(['a', 'b']), true)
  assert.equal(disk.size, 0)
  assert.equal(store.getIssue(), null)
})

test('a successful delete also discards a buffered write and resolves read quarantine', () => {
  const { store, disk, fail } = fixture()
  fail.get = true
  store.read('a', [])
  store.write('a', ['temporary'])
  assert.equal(store.remove('a'), true)
  fail.get = false
  assert.deepEqual(store.read('a', []), [])
  assert.equal(store.write('a', ['new']), true)
  assert.deepEqual(disk.get('a'), ['new'])
})

test('subscribers are notified outside render and can unsubscribe', async () => {
  const { store, fail } = fixture()
  let changes = 0
  const unsubscribe = store.subscribe(() => { changes++ })
  fail.set = true
  store.write('a', 1)
  assert.equal(changes, 0)
  await Promise.resolve()
  assert.equal(changes, 1)
  unsubscribe()
  store.remove('a')
  await Promise.resolve()
  assert.equal(changes, 1)
})
