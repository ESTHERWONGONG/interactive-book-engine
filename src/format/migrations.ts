import type { Book, Migration } from './model.ts'

// Edition labels are opaque. A new release only reads older editions the author
// has explicitly connected to this one, even if their version numbers look close.
export function migrationPath(book: Book, edition: string) {
  const target = book.manifest.version
  const steps: Migration[] = []
  const seen = new Set<string>()
  while (edition !== target) {
    if (seen.has(edition)) throw Error('存档迁移路径存在循环')
    seen.add(edition)
    const links = book.rules.migrations?.filter((m) => m.from === edition) ?? []
    if (links.length !== 1) throw Error('缺少唯一的迁移路径 ' + edition + ' → ' + target)
    steps.push(links[0])
    edition = links[0].to
  }
  return steps
}

export function stateKeys(book: Book) {
  const events = book.nodes.flatMap((n) => [
    ...(n.enter ?? []),
    ...(n.choices ?? []).flatMap((c) => c.effects ?? []),
  ])
  return {
    nodes: new Set(book.nodes.map((n) => n.id)),
    variables: new Set(Object.keys(book.rules.variables ?? {})),
    items: new Set(Object.keys(book.rules.items ?? {})),
    flags: new Set(events.flatMap((e) => ('flag' in e.action ? [e.action.flag] : []))),
    once: new Set(events.flatMap((e) => (e.once ? [e.once] : []))),
    achievements: new Set(book.rules.achievements?.map((a) => a.id)),
    endings: new Set([
      ...book.nodes.flatMap((n) => (n.ending ? [n.ending.id] : [])),
      ...(book.rules.endings ?? []).map((e) => e.ending.id),
    ]),
  }
}

export function checkMigrations(book: Book) {
  const errors: string[] = []
  if (!book.rules.migrations?.length) return errors
  const keys = stateKeys(book)
  for (const m of book.rules.migrations) {
    if (m.from === book.manifest.version) errors.push('迁移不能从当前版出发')
    let tail: Migration[]
    try {
      tail = migrationPath(book, m.from).slice(1)
    } catch (e) {
      errors.push((e as Error).message)
      continue
    }
    for (const type of Object.keys(keys) as (keyof typeof keys)[]) {
      const targets = Object.values(m[type] ?? {}).map((k) =>
        tail.reduce((v, t) => t[type]?.[v] ?? v, k),
      )
      if (targets.length !== new Set(targets).size) errors.push(m.from + ' 迁移目标重复 ' + type)
      for (const id of targets)
        if (!keys[type].has(id)) errors.push(m.from + ' 未知迁移目标 ' + type + ' ' + id)
    }
    for (const [key, value] of Object.entries(m.defaults ?? {})) {
      const id = tail.reduce((v, t) => t.variables?.[v] ?? v, key)
      const variable = book.rules.variables?.[id]
      if (
        !variable ||
        typeof value !== typeof variable.initial ||
        (typeof value === 'number' &&
          (value < (variable.min ?? -Infinity) || value > (variable.max ?? Infinity)))
      )
        errors.push(m.from + ' 迁移初值错误 ' + key)
    }
  }
  return errors
}
