import { reading } from '../format/reading'
import type { Book, Manifest } from '../format/model.ts'
import { engine, type Session } from '../core/engine.ts'
import {
  migrateLegacy,
  restore,
  save,
  needsUpgrade,
  type StoredSave,
  type Locator,
} from '../core/saves.ts'

import { migrationPath } from '../format/migrations.ts'
export type Mark = {
  edition?: string
  id: string
  node: string
  position: number
  locator?: Locator
  created: number
  note: string
  quote?: string
  anchor?: string
  offset?: number
  color?: string
}
export type Panel =
  | '目录'
  | '阅读设置'
  | '知识库'
  | '阅读历程'
  | '书签与笔记'
  | '存档'
  | '搜索'
  | '图版'
  | '书架'
  | '关于本书'
  | '阅读指南'
  | '词条'
  | '关系'
  | '时间轴'
  | '人物图鉴'
  | '地图'
  | '章节速览'
  | '朗读'
export const defaults = {
  theme: 'paper',
  font: '宋体',
  size: 19,
  line: 1.95,
  gap: 1.12,
  width: 690,
  indent: true,
  terms: '首次',
  assist: true,
  numbers: false,
  stats: true,
  full: false,
  motion: true,
  music: 45,
  sound: 0,
  rate: 1,
}
export type Prefs = typeof defaults
export const guided = (m: Manifest) =>
  !!reading(m)?.tour && new URLSearchParams(location.search).get('tour') === '1'
export const prefix = (m: Manifest, mode: Session['mode']) =>
  'ibe:1:' + m.id + ':' + mode + ':' + (guided(m) ? 'tour:' : '')
export const base = import.meta.env.BASE_URL
export const asset = (m: Manifest, path: string) =>
  base +
  (path.startsWith('images/') ? '' : 'library/' + m.id + '/') +
  path.split('/').map(encodeURIComponent).join('/')
export function read<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key)
    return s ? (JSON.parse(s) ?? fallback) : fallback
  } catch {
    return fallback
  }
}
export function persist(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
// Preserve the exact JSON bytes. Idempotent even under StrictMode, a full disk
// or a reload between creating the backup and writing the new checkpoint.
export function backups(key: string) {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(key + ':original:'))
      .sort()
      .reverse()
  } catch {
    return []
  }
}
export function preserve(key: string, raw: string) {
  try {
    if (localStorage.getItem(key) !== raw) return false
    if (backups(key).some((k) => localStorage.getItem(k) === raw)) return true
    const id = key + ':original:' + Date.now()
    if (localStorage.getItem(id) !== null) return false
    localStorage.setItem(id, raw)
    return localStorage.getItem(id) === raw
  } catch {
    return false
  }
}
export function initial(book: Book, mode: Session['mode']) {
  const key = prefix(book.manifest, mode) + 'auto'
  const legacy = guided(book.manifest) ? undefined : book.manifest.legacy
  const fresh = () => save(book, engine(book).start(mode))
  try {
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      const old = JSON.parse(raw)
      const record = restore(book, old, mode)
      if (!needsUpgrade(book, old)) return { record, resumed: true }
      if (!preserve(key, raw))
        return {
          record,
          resumed: true,
          blocked: true,
          message: '已读取旧档，但无法备份。自动保存已暂停，请导出进度。',
        }
      return { record, resumed: true, message: '旧档已升级。可在存档面板导出升级前原档。' }
    }
    const original = mode === 'story' && legacy && localStorage.getItem(legacy.key)
    if (original) {
      const record = migrateLegacy(book, JSON.parse(original))
      return { record, resumed: true, message: '已读取旧版进度，原存档已保留。' }
    }
    return { record: fresh(), resumed: false }
  } catch {
    return {
      record: fresh(),
      resumed: false,
      blocked: true,
      message: '存档格式不兼容或本机存储不可用，已保留原始数据。请从存档面板恢复，或另存新档。',
    }
  }
}
export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export function exportSave(record: StoredSave) {
  download(record.book + '-' + record.name + '.json', JSON.stringify(record, null, 2))
}

// Larger user-created archives belong in IndexedDB. Keep synchronous checkpoints
// small and immediately writable during pagehide, including on the old origin.
export type Archive = { marks: Mark[]; slots: StoredSave[] }
const dbName = 'interactive-books'
function archiveStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('archives')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(Error('存储升级被阻止'))
  })
}
type Stored<T> = { saved: number; data: T }
async function archiveTransaction<T>(id: string, value?: Stored<T>): Promise<Stored<T> | undefined> {
  const db = await archiveStore()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('archives', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('archives')
      const query = value ? store.put(value, id) : store.get(id)
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve(value ?? query.result)
    })
  } finally {
    db.close()
  }
}
async function fetchList<T>(key: string): Promise<T[]> {
  const fallback = read<Stored<T[]> | null>(key + ':fallback', null)
  const result = await archiveTransaction<T[]>(key).catch(() => undefined)
  const data =
    (fallback && (!result || fallback.saved >= result.saved) ? fallback : result)?.data ??
    read<T[]>(key, [])
  return Array.isArray(data) ? data : []
}
export async function archives(key: string, book: Book): Promise<Archive> {
  const [marks, slots] = await Promise.all([
    fetchList<Mark>(key + 'marks'),
    fetchList<StoredSave>(key + 'slots'),
  ])
  return {
    marks: marks
      .filter((m) => m && typeof m.node === 'string')
      .map((m) => {
        if (!m.edition || m.edition === book.manifest.version) return m
        try {
          const next = { ...m }
          for (const change of migrationPath(book, m.edition)) {
            next.node = change.nodes?.[next.node] ?? next.node
            if (change.resetPosition) {
              next.position = 0
              delete next.locator
            }
          }
          return { ...next, edition: book.manifest.version }
        } catch {
          return m
        }
      }),
    slots: slots.filter((v) => v && typeof v.session?.id === 'string' && typeof v.name === 'string'),
  }
}
let writes = Promise.resolve(true)
export function writeList(key: string, data: StoredSave[] | Mark[]) {
  const value = { saved: Date.now(), data }
  writes = writes.then(async () => {
    try {
      await archiveTransaction(key, value)
      return true
    } catch {
      return persist(key + ':fallback', value)
    }
  })
  return writes
}
export function tab(key: string, value?: string) {
  try {
    if (value !== undefined) sessionStorage.setItem(key, value)
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}
