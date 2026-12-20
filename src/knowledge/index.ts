import { reading } from '../format/reading.ts'
import type { Book, Entity } from '../format/model.ts'
import { matches, type Session } from '../core/engine.ts'

export function normalize(value: string) {
  return value
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[\p{M}\s·‧•.，,\-—_’']/gu, '')
}
export function visibleEntities(book: Book, s: Session, full: boolean) {
  const enabled = book.manifest.features
  if (!enabled.some((f) => ['glossary', 'characters', 'timeline', 'map', 'relationships'].includes(f)))
    return []
  return book.entities
    .filter(
      (e) =>
        (enabled.includes('characters') || e.type !== '人物') &&
        (enabled.includes('timeline') || e.type !== '事件'),
    )
    .filter((e) => full || ((!e.since || (!!s.time && e.since <= s.time)) && matches(e.unlock, s)))
    .map((e) => {
      const revisions = e.revisions?.filter((r) => full || (!!s.time && r.since <= s.time)) ?? []
      const current = revisions.at(-1)
      return {
        ...e,
        revisions,
        related: current?.related ?? e.related,
        description: [e.description, ...revisions.map((r) => r.since + ' · ' + r.description)].join(
          '\n\n',
        ),
      }
    })
}
export function buildIndex(entities: Entity[]) {
  const terms = new Map<string, Entity>()
  for (const e of entities)
    for (const label of [e.name, ...(e.aliases ?? [])]) {
      const key = normalize(label)
      if (key.length > 1 && !terms.has(key)) terms.set(key, e)
    }
  const starts = new Map<string, string[]>()
  for (const key of [...terms.keys()].sort((a, b) => b.length - a.length)) {
    const list = starts.get(key[0]) ?? []
    list.push(key)
    starts.set(key[0], list)
  }
  function find(text: string) {
    const hits: { start: number; end: number; entity: Entity }[] = []
    let flat = ''
    const offsets: number[] = []
    for (let i = 0; i < text.length; i++) {
      const ch = normalize(text[i])
      flat += ch
      for (let j = 0; j < ch.length; j++) offsets.push(i)
    }
    for (let i = 0; i < flat.length; i++) {
      const word = starts.get(flat[i])?.find((w) => flat.startsWith(w, i))
      if (word) {
        hits.push({ start: offsets[i], end: offsets[i + word.length - 1] + 1, entity: terms.get(word)! })
        i += word.length - 1
      }
    }
    return hits
  }
  return { find, terms }
}
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a.length < 3) return false
  let i = 0,
    j = 0,
    miss = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++miss > 1) return false
    if (a.length <= b.length) i++
    if (a.length >= b.length) j++
  }
  return miss + (a.length - i) + (b.length - j) <= 1
}
export function searchEntities(entities: Entity[], term: string) {
  const q = normalize(term)
  if (!q) return entities
  // Put exact names and aliases ahead of mentions inside other biographies.
  const groups: Entity[][] = [[], [], [], []]
  for (const e of entities) {
    const names = [e.name, ...(e.aliases ?? [])].map(normalize)
    if (names.includes(q)) groups[0].push(e)
    else if (names.some((n) => n.includes(q))) groups[1].push(e)
    else if (names.some((n) => near(q, n))) groups[2].push(e)
    else if (normalize(e.description).includes(q)) groups[3].push(e)
  }
  return groups.flat()
}

export function connections(book: Book, visible: Entity[], at: string | undefined, full: boolean) {
  const available = new Set(visible.map((e) => e.id))
  return (reading(book.manifest)?.relations ?? [])
    .filter((r) => available.has(r.left) && available.has(r.right) && (full || (!!at && r.since <= at)))
    .sort((a, b) => a.since.localeCompare(b.since))
}
