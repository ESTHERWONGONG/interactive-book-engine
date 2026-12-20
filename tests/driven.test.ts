import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile } from '../scripts/books.ts'
import { assertDistributable, distribute } from '../scripts/distribute.ts'
import { buildLocal } from '../scripts/local.ts'
import { engine } from '../src/core/engine.ts'
import { analyze, loadBook } from '../src/format/validate.ts'
import { searchEntities } from '../src/knowledge/index.ts'
import { migrateLegacy } from '../src/core/saves.ts'
test('本地作品不能导出到公共书架，未声明引擎版本不能进行外部构建', async () => {
  const book = compile('books/bells')
  assertDistributable(book)
  book.manifest.extensions = { distribution: 'local-only' }
  assert.throws(() => assertDistributable(book), /禁止/)
  await assert.rejects(distribute([book], 'dist'), /禁止/)
  await assert.rejects(buildLocal('books/bells'), /版本不匹配/)
})
test('诊断区分条件阻断、原稿缺文和可解谜题，保留原始选项位置并隔离状态', () => {
  const b = compile('books/platform')
  const start = b.nodes[0]
  start.source = 'demo.md#L7'
  const r = engine(b),
    s = r.start()
  const state = r.inspect(s)
  assert.deepEqual(
    state.exits.map((e) => [e.index, e.enabled]),
    [
      [0, true],
      [1, true],
      [2, false],
    ],
  )
  assert.equal(state.source, start.source)
  state.changes[0].after = false
  assert.equal(s.history[0].changes[0].after, true)
  start.choices = start.choices!.slice(2)
  assert(r.inspect(s).blocked)
  start.pending = '编辑复核'
  assert(!r.inspect(s).blocked)
  delete start.pending
  start.puzzle = { prompt: '输入答案', answer: 'secret', to: 'answer' }
  assert.equal(r.inspect(s).blocked, false)
  assert(!JSON.stringify(r.inspect(s)).includes('secret'))
  assert(!r.inspect(r.solve(s, 'secret')).blocked)
})
test('条件引用的标记必须存在设置来源', () => {
  const b = compile('books/platform')
  b.nodes[0].choices![0].when = { flag: 'open' }
  assert(analyze(b).errors.some((e) => e.includes('open')))
  b.nodes[0].enter!.push({ reason: '开门', action: { flag: 'open' } })
  assert.deepEqual(analyze(b).errors, [])
})
test('专名与别名精确命中优先于其他条目释义', () => {
  const [a, b] = compile('books/platform').entities
  assert.equal(
    searchEntities(
      [
        { ...a, description: 'Station' },
        { ...b, aliases: ['Station'] },
      ],
      'STATION',
    )[0].id,
    b.id,
  )
})
test('导入旧版行程时恢复已支付的一次性出发成本标记，不改写余额', () => {
  const b = compile('books/bells')
  b.manifest.legacy = { key: 'before', variables: { coins: 'light' } }
  const [first, second] = b.nodes
  first.choices = [
    {
      to: second.id,
      text: '继续',
      effects: [{ once: 'paid', reason: '车票', action: { add: 'light', by: -1 } }],
    },
  ]
  const { session } = migrateLegacy(b, {
    currentId: second.id,
    history: [first.id],
    visitedNodes: [first.id],
    coins: 1,
  })
  assert(session.fired.includes('paid'))
  assert.equal(session.values.light, 1)
})

test('拒绝日历错误、无图地图、模块缺失和同名变量道具', () => {
  const b = compile('books/bells')
  const first = b.nodes[0]
  assert.throws(() => loadBook({ ...b, nodes: [{ ...first, time: '1793-02-30' }, ...b.nodes.slice(1)] }))
  const map = structuredClone(b)
  map.manifest.features.push('map')
  assert.throws(() => loadBook(map), /底图/)
  const duplicate = structuredClone(b)
  duplicate.manifest.features.push('inventory')
  duplicate.rules.items = { light: { label: '灯' } }
  assert.throws(() => loadBook(duplicate), /同名/)
  first.audio = 'assets/test.mp3'
  assert.throws(() => loadBook(b), /audio/)
})

test('导读拒绝不存在、重复或跳过的节点，关系校验日期和双方', () => {
  const b = compile('books/platform')
  const start = b.manifest.start
  const to = b.nodes.find((n) => n.id === start)!.choices![0].to
  const act = { title: '序', nodes: [start, to] }
  b.manifest.extensions = { reading: { tour: { title: '试读', acts: [act] } } }
  assert.deepEqual(analyze(b).errors, [])
  act.nodes.push(start, 'missing')
  assert.match(analyze(b).errors.join(), /导读章节不能重复/)
  assert.match(analyze(b).errors.join(), /导读跳转无效/)
  const relation = {
    left: 'absent',
    right: 'person',
    node: start,
    since: '1999-02-29',
    kind: '会面',
    note: '站台',
  }
  b.manifest.extensions = { reading: { relations: [relation] } }
  assert.match(analyze(b).errors.join(), /导读格式错误/)
  relation.since = '2000-02-29'
  assert.match(analyze(b).errors.join(), /关系来源或对象无效/)
})
