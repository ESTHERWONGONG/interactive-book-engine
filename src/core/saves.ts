import { z } from 'zod'
import { migrationPath, stateKeys } from '../format/migrations.ts'
import { identifier, type Book, type Migration } from '../format/model.ts'
import { engine, matches, snapshot, type Session, type Step } from './engine.ts'

const scalar = z.union([z.string(), z.boolean(), z.number()])
const ids = z.array(identifier)
const frame = z.object({
  id: identifier,
  values: z.record(identifier, scalar),
  inventory: ids,
  flags: ids,
  fired: ids,
  achievements: ids,
  time: z.string().optional(),
  ending: z.object({ id: identifier, title: z.string(), epilogue: identifier.optional() }).optional(),
})
const step = z.object({
  frame,
  changes: z.array(
    z.object({ key: identifier, before: scalar, after: scalar, reason: z.string(), node: identifier }),
  ),
  choice: z.string().optional(),
  tag: z.string().optional(),
})
const locator = z.object({
  block: z.string().min(1).max(120),
  fraction: z.number().min(0).max(1),
  gap: z.number().min(0).max(60),
})
export type Locator = z.infer<typeof locator>
export const saveV1Schema = z.object({
  version: z.literal(1),
  book: z.string(),
  edition: z.string(),
  name: z.string(),
  updated: z.number(),
  position: z.number().nonnegative(),
  locator: locator.optional(),
  session: frame.extend({
    visited: ids,
    mode: z.enum(['story', 'explore']),
    history: z.array(step).min(1),
    unlocked: ids,
  }),
})
export const saveSchema = saveV1Schema.extend({ version: z.literal(2), bookFormat: z.literal('1.0') })
const supported = z.discriminatedUnion('version', [saveV1Schema, saveSchema])
export type Save = z.infer<typeof saveSchema>
export type StoredSave = z.infer<typeof supported>
export function needsUpgrade(book: Book, record: StoredSave) {
  return record.version === 1 || record.edition !== book.manifest.version
}
export function save(
  book: Book,
  session: Session,
  position = 0,
  name = '自动存档',
  locator?: Locator,
): Save {
  return {
    version: 2,
    bookFormat: book.manifest.formatVersion,
    book: book.manifest.id,
    edition: book.manifest.version,
    session,
    position: Math.max(0, position),
    locator,
    name,
    updated: Date.now(),
  }
}
function uniqueIds(ids: string[], map?: Record<string, string>) {
  const result = ids.map((id) => map?.[id] ?? id)
  if (new Set(result).size !== ids.length) throw Error('存档迁移发生标识冲突')
  return result
}

// The schema parser already cloned the record. Only transform this copy. Never
// run entry events, re-score choices or fabricate any missing historical steps.
function applyEdition(save: Save, m: Migration) {
  const s = save.session
  const node = (id: string) => m.nodes?.[id] ?? id
  for (const f of [s, ...s.history.map((h) => h.frame)]) {
    f.id = node(f.id)
    f.inventory = uniqueIds(f.inventory, m.items)
    f.fired = uniqueIds(f.fired, m.once)
    f.achievements = uniqueIds(f.achievements, m.achievements)
    f.flags = uniqueIds(f.flags, m.flags)
    const nextKeys = uniqueIds(Object.keys(f.values), m.variables)
    const values = Object.values(f.values)
    f.values = Object.fromEntries(nextKeys.map((key, i) => [key, values[i]]))
    for (const [key, v] of Object.entries(m.defaults ?? {})) {
      if (Object.hasOwn(f.values, key)) throw Error('存档已有数值，拒绝覆盖')
      f.values[key] = v
    }
    if (f.ending) {
      f.ending.id = m.endings?.[f.ending.id] ?? f.ending.id
      if (f.ending.epilogue) f.ending.epilogue = node(f.ending.epilogue)
    }
  }
  for (const h of s.history) {
    for (const change of h.changes) {
      change.node = node(change.node)
      const key = change.key
      if (m.variables?.[key] && m.items?.[key]) throw Error('存档变更项映射不明确')
      change.key = m.variables?.[key] ?? m.items?.[key] ?? key
    }
  }
  s.visited = uniqueIds(s.visited, m.nodes)
  s.unlocked = uniqueIds(s.unlocked, m.endings)
  if (m.resetPosition) {
    save.position = 0
    delete save.locator
  }
  save.edition = m.to
}

export function restore(book: Book, raw: unknown, mode: Session['mode']): Save {
  const parsed = supported.safeParse(raw)
  if (!parsed.success) throw Error('不支持的存档格式或数据不完整')
  const original = parsed.data
  if (original.book !== book.manifest.id || mode !== original.session.mode)
    throw Error('作品或阅读模式不匹配')
  const record: Save = original.version === 1 ? { ...original, version: 2, bookFormat: '1.0' } : original
  if (record.bookFormat !== book.manifest.formatVersion) throw Error('不支持的作品格式')
  for (const transition of migrationPath(book, record.edition)) applyEdition(record, transition)
  const s = record.session
  const keys = stateKeys(book)
  const valid = (list: string[], set: Set<string>) => {
    if (list.length !== new Set(list).size || list.some((k) => !set.has(k)))
      throw Error('存档中含有失效或重复的标识')
  }
  valid(s.unlocked, keys.endings)
  valid(s.visited, keys.nodes)
  for (const h of s.history)
    for (const change of h.changes) {
      if (
        !keys.nodes.has(change.node) ||
        (!keys.variables.has(change.key) && !keys.items.has(change.key))
      )
        throw Error('存档变更记录与本版不兼容')
      const v = book.rules.variables?.[change.key]
      const type = v ? typeof v.initial : 'boolean'
      if (typeof change.before !== type || typeof change.after !== type)
        throw Error('存档变更记录的类型不匹配')
    }
  const { get } = engine(book)
  const allEndings = [
    ...book.nodes.flatMap((n) => (n.ending ? [n.ending] : [])),
    ...(book.rules.endings ?? []).map((r) => r.ending),
  ]
  const vars = Object.entries(book.rules.variables ?? {})
  const completed = new Set(s.visited)
  for (const f of [s, ...s.history.map((h) => h.frame)]) {
    get(f.id)
    valid(f.inventory, keys.items)
    valid(f.fired, keys.once)
    valid(f.flags, keys.flags)
    valid(f.achievements, keys.achievements)
    if (f.ending) {
      const ending = f.ending
      if (
        !allEndings.some((end) => end.id === ending.id && end.epilogue === ending.epilogue) ||
        !s.unlocked.includes(ending.id)
      )
        throw Error('结局或尾声无法迁移')
    }
    if (!completed.has(f.id)) throw Error('存档行程不一致')
    if (Object.keys(f.values).length !== vars.length) throw Error('变量无法迁移')
    for (const [key, v] of vars) {
      const x = f.values[key]
      if (
        typeof v.initial !== typeof x ||
        (typeof x === 'number' && (x < (v.min ?? -Infinity) || x > (v.max ?? Infinity)))
      )
        throw Error('变量无法迁移')
    }
  }
  const last = s.history.at(-1)!.frame
  if (
    last.id !== s.id ||
    last.time !== s.time ||
    vars.some(([k]) => s.values[k] !== last.values[k]) ||
    (['inventory', 'flags', 'fired', 'achievements', 'ending'] as const).some(
      (k) => JSON.stringify(s[k]) !== JSON.stringify(last[k]),
    )
  )
    throw Error('存档快照与行程不一致')
  return record
}

const legacyStep = z.union([
  identifier,
  z.object({ nodeId: identifier, choiceMade: z.string().optional() }),
])
export function migrateLegacy(book: Book, input: unknown) {
  if (
    input &&
    typeof input === 'object' &&
    ('book' in input || 'version' in input || 'session' in input)
  )
    throw Error('旧版存档标识冲突')
  const spec = book.manifest.legacy
  if (!spec) throw Error('本书不支持旧存档')
  const old = z
    .object({ currentId: identifier, visitedNodes: ids, history: z.array(legacyStep) })
    .passthrough()
    .parse(input)
  const runtime = engine(book)
  const s = runtime.start()
  const steps = old.history.map((v) =>
    typeof v === 'string' ? { nodeId: v, choiceMade: undefined } : v,
  )
  if (steps.at(-1)?.nodeId !== old.currentId)
    steps.push({ nodeId: old.currentId, choiceMade: undefined })
  s.visited = [...new Set([...old.visitedNodes, ...steps.map((h) => h.nodeId)])]
  s.visited.forEach(runtime.get)
  for (const [oldKey, key] of Object.entries(spec.variables)) s.values[key] = scalar.parse(old[oldKey])
  // Old saves have final balances only. Never reapply scores or invent historical deltas.
  for (const id of s.visited)
    for (const e of runtime.get(id).enter ?? []) {
      if (e.once && !e.when && !s.fired.includes(e.once)) s.fired.push(e.once)
      if ('give' in e.action && !e.when && !s.inventory.includes(e.action.give))
        s.inventory.push(e.action.give)
    }
  // A legacy balance already includes previous costs. Recover only one-shot
  // markers whose route is unambiguous. Never replay a payment during import.
  for (const [i, step] of steps.entries()) {
    const node = runtime.get(step.nodeId)
    const from = steps[i - 1]?.nodeId
    for (const e of node.enter ?? []) {
      const rule = e.when
      const originOnly =
        rule && ('from' in rule || ('any' in rule && rule.any.every((a) => 'from' in a)))
      if (
        e.once &&
        'add' in e.action &&
        from &&
        originOnly &&
        matches(rule, s, from) &&
        !s.fired.includes(e.once)
      )
        s.fired.push(e.once)
    }
    const edges = node.choices?.filter((c) => c.to === steps[i + 1]?.nodeId)
    if (edges?.length !== 1) continue
    for (const e of edges[0].effects ?? [])
      if (e.once && !e.when && 'add' in e.action && !s.fired.includes(e.once)) s.fired.push(e.once)
  }
  s.history = steps.map(({ nodeId }, i): Step => {
    s.id = nodeId
    s.time = runtime.get(nodeId).time ?? s.time
    return { frame: snapshot(s), changes: [], choice: steps[i - 1]?.choiceMade }
  })
  s.ending = book.rules.endings?.find((r) => matches(r.when, s))?.ending ?? runtime.get(s.id).ending
  if (s.ending) s.unlocked.push(s.ending.id)
  s.history.at(-1)!.frame = snapshot(s)
  return restore(book, save(book, s, 0, '旧版迁移'), 'story')
}
