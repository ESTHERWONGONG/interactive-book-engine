import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compile, create, knowledgeIndex, localized } from '../scripts/books.ts'
import { assets } from '../scripts/distribute.ts'
test('作者模板、无损导入、稳定 ID 和保护已有作品', () => {
  const root = mkdtempSync(join(tmpdir(), 'book-test-'))
  const f = join(root, 'test.md')
  writeFileSync(f, '### foo-bar\n\n正文\n\n### second\n\n结尾')
  assert.equal(compile(create('my-story', '故事', f, root)).manifest.start, 'foo-bar')
  assert.throws(() => create('my-story', 'test', f, root))
  assert.throws(() => create('../other', 'bad', f, root))
  assert.equal(compile(create('plain', '入门', undefined, root)).nodes.length, 2)
})
test('多语言数据、知识索引和丢失文件校验', () => {
  const book = compile('books/tide')
  assert.equal(localized(book, 'books/tide', 'en').nodes[1].title, 'Stone Steps')
  const index = knowledgeIndex(compile('books/platform'))
  assert(index.references.hall.includes('station'))
  book.manifest.cover = 'assets/missing.png'
  assert.throws(() => assets(book, 'books/tide'))
})

test('作者指南可直接编译，示例两条路径分别抵达各自结局', async () => {
  const { readFileSync, mkdirSync } = await import('node:fs')
  const { engine } = await import('../src/core/engine.ts')
  const root = mkdtempSync(join(tmpdir(), 'book-guide-'))
  const story = create('riverside', '河边的信', undefined, root)
  assert.equal(compile(story).manifest.id, 'riverside')
  const imported = create('copy-of-river', '河边的信 · 试读', join(story, 'content/chapters.md'), root)
  assert.equal(compile(imported).nodes.length, 2)
  const guide = readFileSync('docs/FORMAT.md', 'utf8')
  const book = join(root, 'lighthouse')
  const files = [...guide.matchAll(/^### ([a-z./]+)\n\n```(?:markdown|json)\n([\s\S]*?)\n```/gm)]
  assert.deepEqual(
    files.map((f) => f[1]),
    ['manifest.json', 'content/chapters.md', 'rules/index.json', 'nodes.json'],
  )
  for (const [, filename, text] of files) {
    const path = join(book, filename)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, text)
  }
  const game = engine(compile(book))
  for (const [i, id] of ['night', 'morning'].entries()) {
    const hill = game.choose(game.start(), i)
    assert.equal(hill.id, 'hill')
    assert.equal(game.choices(hill).length, 1)
    assert.equal(game.choose(hill, 0).ending?.id, id)
  }
})
