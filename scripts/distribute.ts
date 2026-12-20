import { reading } from '../src/format/reading.ts'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  copyFileSync,
  writeFileSync,
  lstatSync,
} from 'node:fs'
import { join, dirname, resolve, relative, sep } from 'node:path'
import { createHash } from 'node:crypto'
import type { Book } from '../src/format/model.ts'

export function assertDistributable(book: Book) {
  const policy = book.manifest.extensions?.distribution
  if (policy !== undefined && policy !== 'public')
    throw Error('作品禁止公开导出或进入公共书架 ' + book.manifest.id)
}

export function assets(book: Book, root: string, sharedRoot = 'public') {
  const all = new Map<string, string>()
  const add = (s?: string) => {
    if (!s) return
    if (!/^(images|assets)\//.test(s) || s.includes('..') || s.includes('\\'))
      throw Error('资源路径无效 ' + s)
    const shared = s.startsWith('images/')
    const base = shared ? sharedRoot : root
    const src = join(base, s)
    if (!existsSync(src) || !lstatSync(src).isFile()) throw Error('缺少资源 ' + src)
    const target = shared ? s : 'library/' + book.manifest.id + '/' + s
    all.set(target, src)
  }
  const m = book.manifest
  for (const act of reading(m)?.tour?.acts ?? []) add(act.sound)
  add(m.cover)
  add(m.style?.art)
  add(m.map?.image)
  for (const e of book.entities) add(e.portrait)
  for (const n of book.nodes) {
    n.images?.forEach((i) => add(i.src))
    add(n.audio)
    add(n.video)
    for (const match of n.body.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) add(match[1])
  }
  return all
}

export async function distribute(books: Book[], dest: string) {
  books.forEach(assertDistributable)
  const { build } = await import('vite')
  const root = resolve(dest)
  if (root !== resolve('dist') && !root.startsWith(resolve('release') + sep)) throw Error('导出位置无效')
  await build({ build: { outDir: root, emptyOutDir: true, copyPublicDir: false } })
  function copy(src: string, relativePath: string) {
    const path = join(root, relativePath)
    mkdirSync(dirname(path), { recursive: true })
    copyFileSync(src, path)
  }
  const catalog = books.map((b) => b.manifest)
  const library = join(root, 'library')
  mkdirSync(library, { recursive: true })
  writeFileSync(join(library, 'catalog.json'), JSON.stringify(catalog))
  for (const b of books) {
    const name = b.manifest.id
    for (const suffix of ['', ...(b.manifest.locales ?? []).map((l) => '.' + l), '.index']) {
      const file = 'library/' + name + suffix + '.json'
      copy('public/' + file, file)
      if (suffix !== '.index') {
        const edition = JSON.parse(readFileSync('public/' + file, 'utf8')) as Book
        assertDistributable(edition)
        for (const [target, src] of assets(edition, 'books/' + name)) copy(src, target)
      }
    }
  }
  copy('public/book.svg', 'book.svg')
  const title = catalog.length === 1 ? catalog[0].title : '互动书架'
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  writeFileSync(
    join(root, 'manifest.webmanifest'),
    JSON.stringify({ ...manifest, name: title, short_name: title }),
  )
  const paths = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => lstatSync(join(root, f)).isFile())
    .sort()
  const hash = createHash('sha256').update(readFileSync('scripts/service-worker.js'))
  for (const file of paths) hash.update(file).update(readFileSync(join(root, file)))
  const version = hash.digest('hex').slice(0, 16)
  const core = paths.filter(
    (f) => !f.startsWith('images/') && !f.includes('/assets/') && !f.endsWith('.index.json'),
  )
  for (const m of catalog)
    for (const path of [m.cover, m.style?.art]) {
      if (path) core.push(path.startsWith('images/') ? path : 'library/' + m.id + '/' + path)
    }
  const worker = readFileSync('scripts/service-worker.js', 'utf8')
    .replace('__VERSION__', version)
    .replace('__CORE__', JSON.stringify([...new Set(core)]))
  writeFileSync(join(root, 'sw.js'), worker)
  console.log('静态目录', relative(process.cwd(), root), catalog.map((m) => m.id).join(', '), version)
}
