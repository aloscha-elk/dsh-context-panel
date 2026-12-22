import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

function loadInternals(react = {}) {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const marker = '    return {\n      name: NS,'
  assert.ok(source.includes(marker), 'client.js export marker is present')
  const instrumented = source.replace(
    marker,
    '    return {\n      __testing: { contextOccupancy, buildModel, nodeChars, messageWeights, usePressureSelection },\n      name: NS,'
  )
  let definition
  vm.runInNewContext(instrumented, {
    window: { __ModuleLoader__: { load(loaded) { definition = loaded } } }
  }, { filename: 'client.js' })
  const plugin = definition.factory((id) => id === 'react' ? react : { createPortal() {} })
  return plugin.__testing
}

const { contextOccupancy, buildModel, messageWeights, nodeChars } = loadInternals()

test('contextOccupancy rejects missing, negative and non-positive values', () => {
  assert.equal(contextOccupancy(undefined), null)
  assert.equal(contextOccupancy({ projectedTokens: 100, contextWindow: 0 }), null)
  assert.equal(contextOccupancy({ projectedTokens: 100, contextWindow: -1 }), null)
  assert.equal(contextOccupancy({ projectedTokens: Number.NaN, contextWindow: 100 }), null)
  assert.equal(contextOccupancy({ projectedTokens: -1, contextWindow: 100 }), null)
  assert.deepEqual(
    contextOccupancy({ projectedTokens: 100, contextWindow: 1000 }),
    { percent: 10, usedTokens: 100, contextWindow: 1000, projected: true }
  )
  assert.equal(contextOccupancy({ pressureTokens: 100, contextWindow: 1000 }).projected, false)
})

test('buildModel rebases token rows and percentages onto the metered used count', () => {
  const model = buildModel({
    pressure: { projectedTokens: 261000, contextWindow: 1_000_000 },
    breakdown: { systemTokens: 100000, toolsTokens: 50000, messageTokens: 100000 },
    nodes: []
  })
  const byKey = Object.fromEntries(model.rows.map((row) => [row.key, row]))
  assert.equal(model.percent, 26)
  assert.equal(model.usedTokens, 261000)
  assert.equal(model.projected, true)
  assert.equal(model.overTokens, 0)
  assert.ok(Math.abs(byKey['row.system'].tokens - 104400) < 1e-6)
  assert.ok(Math.abs(byKey['row.system'].percent - 10.4) < 1e-6)
  assert.equal(byKey['row.free'].tokens, 739000)
  assert.equal(byKey['row.free'].percent, 74)
  assert.ok(Math.abs(model.rows.reduce((sum, row) => sum + row.tokens, 0) - 1_000_000) < 1e-6)
  assert.ok(Math.abs(model.rows.reduce((sum, row) => sum + row.percent, 0) - 100) < 1e-9)
  assert.ok(Math.abs(model.segments.reduce((sum, row) => sum + row.width, 0) - 26) < 1e-9)
})

test('buildModel never shows more than 100% worth of rows after an over-window sample', () => {
  const model = buildModel({
    pressure: { pressureTokens: 150, contextWindow: 100 },
    breakdown: { systemTokens: 100, messageTokens: 50 },
    nodes: []
  })
  assert.equal(model.percent, 100)
  assert.equal(model.overTokens, 50)
  assert.equal(model.rows.find((row) => row.key === 'row.free').tokens, 0)
  assert.ok(Math.abs(model.rows.reduce((sum, row) => sum + row.percent, 0) - 100) < 1e-9)
  assert.ok(Math.abs(model.rows.reduce((sum, row) => sum + row.tokens, 0) - 100) < 1e-9)
  assert.ok(model.segments.every((segment) => segment.width <= 100))
})

test('buildModel falls back to one message row without a breakdown', () => {
  const model = buildModel({
    pressure: { pressureTokens: 261000, contextWindow: 1_000_000 },
    breakdown: undefined,
    nodes: undefined
  })
  assert.deepEqual(model.rows.map((row) => row.key), ['row.messages', 'row.free'])
  assert.equal(model.rows[0].tokens, 261000)
  assert.equal(model.rows[0].percent, 26)
  assert.deepEqual(model.segments.map((segment) => segment.key), ['row.messages'])
})

test('buildModel accepts a zero-usage sample', () => {
  const model = buildModel({
    pressure: { pressureTokens: 0, contextWindow: 100 },
    breakdown: undefined,
    nodes: []
  })
  assert.equal(model.percent, 0)
  assert.deepEqual(model.rows.map((row) => row.key), ['row.free'])
  assert.equal(model.rows[0].percent, 100)
  assert.deepEqual(model.segments, [])
})

test('messageWeights counts a tool-call argument once and includes subcalls', () => {
  const assistant = {
    kind: 'assistant',
    blocks: [
      { kind: 'text', text: 'abcd' },
      { kind: 'reasoning', text: 'xx' },
      { kind: 'tool-call', callId: 'c1', name: 'x', argsRaw: '0123456789' }
    ]
  }
  const result = {
    kind: 'tool-result',
    callId: 'c1',
    call: { name: 'x', argsRaw: '0123456789' },
    content: [{ type: 'text', text: 'hello' }],
    subCalls: [
      { phase: 'start', callId: 'c2', argsRaw: 'zzzzz', subCalls: [] },
      {
        kind: 'tool-result',
        callId: 'c3',
        call: { name: 'y', argsRaw: 'AAAA' },
        content: [{ type: 'text', text: 'B' }],
        subCalls: []
      }
    ]
  }
  assert.deepEqual(messageWeights([assistant, result]), { user: 0, assistant: 6, tools: 25 })
  assert.deepEqual(nodeChars(result), { user: 0, assistant: 0, tools: 25 })
})

test('the older tool-call node shape still counts arguments and subcalls', () => {
  const old = {
    kind: 'tool-call',
    callId: 'old1',
    argsRaw: 'abcd',
    subCalls: [{ phase: 'start', callId: 'old2', argsRaw: 'xx', subCalls: [] }]
  }
  assert.deepEqual(nodeChars(old), { user: 0, assistant: 0, tools: 6 })
})

test('usePressureSelection waits for a new usage sample before naming the new model', () => {
  const refs = []
  let cursor = 0
  const react = {
    useRef(initial) {
      const index = cursor++
      refs[index] ??= { current: initial }
      return refs[index]
    }
  }
  const { usePressureSelection } = loadInternals(react)
  const modelA = { provider: 'p', model: 'A' }
  const modelB = { provider: 'p', model: 'B' }
  const read = (pressure, selection) => {
    cursor = 0
    return usePressureSelection(pressure, selection)?.model
  }

  assert.equal(read({ pressureTokens: 100 }, { lastUsed: modelA, next: modelA }), 'A')
  assert.equal(read({ pressureTokens: 100 }, { lastUsed: modelA, next: modelB }), 'A')
  assert.equal(read({ pressureTokens: 100 }, { lastUsed: modelB, next: modelB }), 'A')
  assert.equal(read({ pressureTokens: 200 }, { lastUsed: modelB, next: modelB }), 'B')
})
