import test from 'node:test'
import assert from 'node:assert/strict'
import { buildLegacyForkHeader, buildLegacyForkSeed } from '../legacy-fork.js'

test('legacy fork seed marks a balanced prefix without inventing closers', () => {
  const events = [
    { seq: 0, type: 'turn/start', time: 100, data: { turn: 1 } },
    { seq: 1, type: 'step/start', time: 101, data: { turn: 1, step: 1 } },
    { seq: 2, type: 'step/end', time: 102, data: { turn: 1, step: 1 } },
    { seq: 3, type: 'turn/end', time: 103, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const seed = buildLegacyForkSeed(events, 3)
  assert.equal(seed.length, 5)
  assert.deepEqual(seed.slice(0, 4), events)
  assert.deepEqual(seed[4], {
    type: 'session/end-seed',
    seq: 4,
    time: 103,
    data: { inherited: true },
  })
})

test('legacy fork seed closes an open turn with forked tool results', () => {
  const events = [
    { seq: 0, type: 'turn/start', time: 100, data: { turn: 1 } },
    { seq: 1, type: 'step/start', time: 101, data: { turn: 1, step: 1 } },
    {
      seq: 2,
      type: 'assistant/message',
      time: 102,
      data: {
        turn: 1,
        step: 1,
        message: { content: [{ type: 'tool-call', id: 'c1' }, { type: 'tool-call', id: 'c2' }] },
      },
    },
    { seq: 3, type: 'tool/call', time: 103, data: { callId: 'c1' } },
  ]
  const seed = buildLegacyForkSeed(events, 3)
  assert.deepEqual(seed.map(event => [event.seq, event.type]), [
    [0, 'turn/start'],
    [1, 'step/start'],
    [2, 'assistant/message'],
    [3, 'tool/call'],
    [4, 'session/end-seed'],
    [5, 'tool/result'],
    [6, 'tool/result'],
    [7, 'step/end'],
    [8, 'turn/end'],
  ])
  assert.equal(seed[5].data.message.id, 'forked-tool-result-c1-5')
  assert.equal(seed[5].data.error.code, 'TOOL_OUTCOME_UNKNOWN')
  assert.deepEqual(seed[5].sourceEventSeqs, [3])
  assert.equal(seed[6].data.message.id, 'forked-tool-result-c2-6')
  assert.equal(seed[6].data.error.code, 'TOOL_NOT_STARTED')
  assert.equal('sourceEventSeqs' in seed[6], false)
  assert.equal(seed[5].data.message.content[0].text.includes('parent session may have completed it'), true)
  assert.equal(seed[6].data.message.content[0].text.includes('no record of this tool call starting'), true)
  assert.deepEqual(seed[7].data, { turn: 1, step: 1 })
  assert.deepEqual(seed[8].data, { turn: 1, reason: { kind: 'forked' } })
})

test('legacy fork header carries only ordinary seeded session metadata', () => {
  const header = buildLegacyForkHeader({
    header: { version: 4, id: 'session-source', createdAt: 1, cwd: '/source', origin: 'side', isSeeded: false },
  }, 'session-child', '/target', 'standard')
  assert.equal(header.version, 4)
  assert.equal(header.id, 'session-child')
  assert.equal(header.cwd, '/target')
  assert.equal(header.isSeeded, true)
  assert.equal(header.agentPreset, 'standard')
  assert.equal(header.origin, undefined)
  assert.equal(typeof header.createdAt, 'number')
  assert.equal(header.createdAt > 0, true)
})
