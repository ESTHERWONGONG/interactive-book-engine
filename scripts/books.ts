import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, cpSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assets, distribute, assertDistributable } from './distribute.ts'
import { buildIndex } from '../src/knowledge/index.ts'
import { z } from 'zod'
import {
  bookSchema,
  manifestSchema,
  nodesSchema,
  rulesSchema,
  knowledgeSchema,
  type Book,
} from '../src/format/model.ts'
import { saveSchema, saveV1Schema } from '../src/core/saves.ts'
import { loadBook, analyze } from '../src/format/validate.ts'

export const read = (path: string) => readFileSync(path, 'utf8')
export const json = (path: string): unknown => JSON.parse(read(path))
export const write = (path: string, value: unknown, pretty = true) =>
  writeFileSync(path, JSON.stringify(value, null, pretty ? 2 : 0) + '\n')
export function split(text: string) {
  const bodies = new Map<string, string>()
  const parts = text.replace(/\r\n?/g, '\n').split(/^###[ \t]+([^\n]+)$/gm)
  if (parts[0].trim()) bodies.set('intro', parts[0].trim())
  for (let i = 1; i < parts.length; i += 2) {
    const id = parts[i].trim()
    if (bodies.has(id)) throw Error('重复章节 ' + id)
    if (!parts[i + 1].trim()) throw Error('空章节 ' + id)
    bodies.set(id, parts[i + 1].trim())
  }
  return bodies
}
export function compile(root: string): Book {
  const manifest = manifestSchema.parse(json(join(root, 'manifest.json')))
  const file = (f: string) => join(root, f)
  if (existsSync(file('reading.json')))
    manifest.extensions = { ...manifest.extensions, reading: json(file('reading.json')) }
  const bodies = split(read(file('content/chapters.md')))
  const rules = existsSync(file('rules/index.json'))
    ? rulesSchema.parse(json(file('rules/index.json')))
    : { formatVersion: '1.0' }
  const data = existsSync(file('nodes.json')) ? nodesSchema.parse(json(file('nodes.json'))).nodes : []
  const index = new Map(data.map((n) => [n.id, n]))
  if (index.size !== data.length) throw Error('节点 ID 重复')
  for (const id of index.keys()) if (!bodies.has(id)) throw Error('缺正文 ' + id)
  const nodes = [...bodies].map(([id, body]) => ({ ...index.get(id), id, body }))
  const dir = file('knowledge')
  const entities = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .flatMap((f) => knowledgeSchema.parse(json(join(dir, f))).entities)
    : []
  return loadBook({ manifest, rules, nodes, entities })
}
const localeSchema = z.strictObject({
  formatVersion: z.literal('1.0'),
  language: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  description: z.string(),
  titles: z.record(z.string(), z.string()).optional(),
  choices: z.record(z.string(), z.array(z.string())).optional(),
})
export function localized(book: Book, root: string, code: string) {
  const prefix = join(root, 'locales', code)
  const labels = localeSchema.parse(json(join(prefix, 'strings.json')))
  const bodies = split(read(join(prefix, 'chapters.md')))
  if (bodies.size !== book.nodes.length) throw Error('语言包章节数不匹配 ' + code)
  const nodes = book.nodes.map((n) => {
    const options = labels.choices?.[n.id]
    if (options && options.length !== n.choices?.length) throw Error('翻译选项数不匹配 ' + n.id)
    return {
      ...n,
      body: bodies.get(n.id),
      title: labels.titles?.[n.id] ?? n.title,
      choices: n.choices?.map((c, i) => ({ ...c, text: options?.[i] ?? c.text })),
    }
  })
  const manifest = {
    ...book.manifest,
    language: labels.language,
    title: labels.title,
    subtitle: labels.subtitle,
    description: labels.description,
  }
  return loadBook({ ...book, manifest, nodes })
}
export function schemas() {
  mkdirSync('schema', { recursive: true })
  write('schema/save-2.0.json', z.toJSONSchema(saveSchema, { target: 'draft-2020-12', reused: 'ref' }))
  for (const [name, s] of Object.entries({
    book: bookSchema,
    manifest: manifestSchema,
    nodes: nodesSchema,
    rules: rulesSchema,
    knowledge: knowledgeSchema,
    save: saveV1Schema,
    locale: localeSchema,
  }))
    write('schema/' + name + '-1.0.json', z.toJSONSchema(s, { target: 'draft-2020-12', reused: 'ref' }))
}
export function create(id: string, title: string, input?: string, folder = 'books') {
  const template = manifestSchema.parse(json('templates/linear/manifest.json'))
  const text = input ? read(input) : read('templates/linear/content/chapters.md')
  const body = split(text)
  const first = body.keys().next().value
  if (!first) throw Error('缺少正文')
  const m = manifestSchema.parse({ ...template, id, title: title || id, start: first })
  const root = join(folder, id)
  if (existsSync(root)) throw Error('作品已存在，未覆盖 ' + id)
  const nodes = [...body].map(([id, body]) => ({ id, body }))
  loadBook({ manifest: m, rules: { formatVersion: '1.0' }, entities: [], nodes })
  mkdirSync(join(root, 'content'), { recursive: true })
  write(join(root, 'manifest.json'), m)
  writeFileSync(join(root, 'content/chapters.md'), text)
  return root
}
export function knowledgeIndex(book: Book) {
  const { terms, find } = buildIndex(book.entities)
  return {
    formatVersion: '1.0',
    id: book.manifest.id,
    version: book.manifest.version,
    aliases: Object.fromEntries([...terms].map(([k, e]) => [k, e.id])),
    references: Object.fromEntries(
      book.nodes.map((n) => [n.id, [...new Set(find(n.body).map((h) => h.entity.id))]]),
    ),
  }
}
export function prepare(filter?: string, validateOnly = false) {
  const dir = 'public/library'
  const books: Book[] = []
  for (const name of readdirSync('books').sort()) {
    if (filter && name !== filter) continue
    const root = join('books', name)
    if (!existsSync(join(root, 'manifest.json'))) continue
    const book = compile(root)
    if (book.manifest.id !== name) throw Error('目录必须与作品 ID 一致 ' + name)
    const result = analyze(book)
    const localizedBooks = (book.manifest.locales ?? []).map((code) => ({
      code,
      data: localized(book, root, code),
    }))
    for (const edition of [book, ...localizedBooks.map((l) => l.data)]) assets(edition, root)
    console.log(
      name,
      book.nodes.length,
      '节点',
      book.entities.length,
      '词条',
      result.warnings.length,
      '提示',
      result.warnings.join(' / '),
    )
    books.push(book)
    if (validateOnly) continue
    assertDistributable(book)
    mkdirSync(dir, { recursive: true })
    for (const { code, data } of localizedBooks)
      write(join(dir, name + '.' + code + '.json'), data, false)
    if (existsSync(join(root, 'assets')))
      cpSync(join(root, 'assets'), join(dir, name, 'assets'), { recursive: true })
    write(join(dir, name + '.json'), book, false)
    write(join(dir, name + '.index.json'), knowledgeIndex(book), false)
  }
  if (!books.length) throw Error('没有找到作品 ' + (filter ?? ''))
  if (!validateOnly && !filter) {
    write(
      dir + '/catalog.json',
      books.map((b) => b.manifest),
    )
    schemas()
  }
  return books
}
async function main() {
  const [cmd = 'help', id, arg, title] = process.argv.slice(2)
  switch (cmd) {
    case 'new':
    case 'import': {
      if (!id || (cmd === 'import' && !arg)) throw Error('需要作品 ID，导入时还须填写 Markdown 路径。')
      const folder = create(id, cmd === 'new' ? arg : title, cmd === 'import' ? arg : undefined)
      console.log('已生成', folder)
      break
    }
    case 'validate':
      prepare(id, true)
      break
    case 'prepare':
    case 'index':
      prepare()
      break
    case 'schema':
      schemas()
      break
    case 'export': {
      const books = prepare(id)
      await distribute(books, id ? 'release/' + id : 'dist')
      break
    }
    case 'preview': {
      const books = prepare()
      if (id && !books.some((b) => b.manifest.id === id)) throw Error('未知作品 ' + id)
      const { createServer } = await import('vite')
      const server = await createServer({ server: { host: '127.0.0.1' } })
      await server.listen()
      console.log('预览', server.resolvedUrls?.local[0] + (id ? '?book=' + id : ''))
      break
    }
    default:
      console.log(
        'npm run books -- new <id> [标题] | import <id> <文件.md> [标题] | validate [id] | index | schema | preview [id] | export [id]',
      )
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
