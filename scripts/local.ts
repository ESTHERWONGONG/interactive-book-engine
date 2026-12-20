// Local single-title build. Never stage an external library in the engine's public tree.
import { dirname, join, resolve } from 'node:path'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build, preview } from 'vite'
import { compile, knowledgeIndex } from './books.ts'
import { assets } from './distribute.ts'

const reader = resolve(import.meta.dirname, '..')
export const engineVersion: string = JSON.parse(
  readFileSync(join(reader, 'package.json'), 'utf8'),
).version
export async function buildLocal(folder: string) {
  const title = resolve(folder)
  const dest = join(title, '.reader-local')
  const book = compile(title)
  const { id, extensions, locales } = book.manifest
  if (extensions?.['engine-version'] !== engineVersion)
    throw Error('作品声明的引擎版本不匹配，当前为 ' + engineVersion)
  if (locales?.length) throw Error('本地单书构建当前只接受单语作品。')
  const files = assets(book, title, resolve(title, '../../public'))
  await build({
    root: reader,
    publicDir: false,
    define: { 'import.meta.env.LOCAL_READER': 'true' },
    build: { outDir: dest, emptyOutDir: true },
  })
  mkdirSync(join(dest, 'library'), { recursive: true })
  for (const [file, value] of [
    ['catalog', [book.manifest]],
    [id, book],
    [id + '.index', knowledgeIndex(book)],
  ] as const)
    writeFileSync(join(dest, 'library', file + '.json'), JSON.stringify(value))
  for (const [path, original] of files) {
    mkdirSync(dirname(join(dest, path)), { recursive: true })
    copyFileSync(original, join(dest, path))
  }
  for (const file of ['book.svg', 'manifest.webmanifest'])
    copyFileSync(join(reader, 'public', file), join(dest, file))
  return dest
}
export async function serveLocal(folder: string, port = 4189) {
  const server = await preview({
    root: reader,
    build: { outDir: resolve(folder, '.reader-local') },
    preview: { host: '127.0.0.1', port, strictPort: true, cors: false },
  })
  server.printUrls()
  return server
}
