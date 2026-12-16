import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { engine } from '../src/core/engine.ts'
import { compile } from '../scripts/books.ts'
import { visibleEntities } from '../src/knowledge/index.ts'
const lib = (name: string) => engine(compile('books/' + name))
test('散文顺读、随机翻页，无属性和游戏入口', () => {
  const r = lib('tide'),
    s = r.start()
  assert.deepEqual(s.values, {})
  assert.equal(r.choose(s, 0).id, 'stairs')
  assert.equal(r.choices(r.jump(s, 'crossing')).length, 0)
})
test('推理任意搜证顺序，钥匙消耗，缺证不可提前结案', () => {
  const b = compile('books/platform'),
    r = engine(b)
  for (const i of [0, 1]) {
    let s = r.start()
    assert.equal(r.choices(s).length, 2)
    assert.equal(visibleEntities(b, s, false).length, 1)
    s = r.choose(r.choose(s, i), 0)
    assert.equal(r.choices(s).length, 1)
    assert.notEqual(r.choices(s)[0].to, 'answer')
    s = r.choose(r.choose(s, 0), 0)
    assert(!s.inventory.includes('key'))
    assert.equal(visibleEntities(b, s, false).length, 3)
    assert.equal(r.choose(s, 0).ending?.id, 'delivered')
  }
})
test('奇幻同一目标不同事件，三个结局与成就', () => {
  const r = lib('bells')
  const a = r.choose(r.start(), 0),
    b = r.choose(r.start(), 1)
  assert.equal(a.id, b.id)
  assert.notDeepEqual(a.values, b.values)
  const endings = [a, b].flatMap((s) => r.choices(s).map((_, i) => r.choose(s, i).ending?.id))
  assert.deepEqual(new Set(endings), new Set(['song', 'city', 'sky']))
  assert.deepEqual(r.choose(a, 1).achievements, ['chorus'])
})
