import { checkReading } from './reading.ts'
import { checkMigrations, stateKeys } from './migrations.ts'
import { bookSchema, type Book, type Event, type Rule, type Feature } from './model.ts'

export function analyze(book: Book) {
  const { nodes, rules, manifest, entities } = book
  const errors: string[] = checkMigrations(book),
    warnings: string[] = []
  const unique = (ids: string[], title: string) => {
    const index = new Set<string>()
    for (const id of ids) {
      if (index.has(id)) errors.push(title + ' 重复 ' + id)
      index.add(id)
    }
    return index
  }
  const keys = unique(
    nodes.map((n) => n.id),
    '节点',
  )
  const names = unique(
    entities.map((e) => e.id),
    '词条',
  )
  unique(manifest.features, '模块')
  const check = (id: string, where: string) => {
    if (!keys.has(id)) errors.push(where + ' 无效跳转 ' + id)
  }
  const related = (id: string, where: string) => {
    if (!names.has(id)) errors.push(where + ' 无效关联 ' + id)
  }
  const checkItem = (id: string, where: string) => {
    if (!rules.items?.[id]) errors.push(where + ' 未声明道具 ' + id)
  }
  const needs = (name: Feature) => {
    if (!manifest.features.includes(name)) errors.push('请启用 ' + name)
  }
  const flags = stateKeys(book).flags
  const testRule = (r: Rule | undefined, where: string): void => {
    if (!r) return
    if ('all' in r || 'any' in r) return ('all' in r ? r.all : r.any).forEach((c) => testRule(c, where))
    if ('not' in r) return testRule(r.not, where)
    if ('flag' in r && !flags.has(r.flag)) errors.push(where + ' 标记没有设置来源 ' + r.flag)
    if ('item' in r) checkItem(r.item, where)
    if ('visited' in r) check(r.visited, where)
    if ('from' in r) check(r.from, where)
    if ('variable' in r) {
      const v = rules.variables?.[r.variable]
      if (
        !v ||
        typeof v.initial !== typeof r.value ||
        (!['eq', 'ne'].includes(r.op) && typeof r.value !== 'number')
      )
        errors.push(where + ' 变量条件不匹配 ' + r.variable)
    }
  }
  const checkEvent = ({ action: a, when }: Event, where: string) => {
    testRule(when, where)
    if ('give' in a) checkItem(a.give, where)
    else if ('take' in a) checkItem(a.take, where)
    else if ('set' in a || 'add' in a) {
      const id = 'add' in a ? a.add : a.set
      if (typeof rules.variables?.[id]?.initial !== typeof ('add' in a ? a.by : a.to))
        errors.push(where + ' 变量类型不匹配 ' + id)
    }
  }
  check(manifest.start, '起点')
  if (nodes.find((n) => n.id === manifest.start)?.reference) errors.push('起点不能是附录')
  if (manifest.locales) unique(manifest.locales, '语言')
  if (manifest.features.includes('map') && !manifest.map) errors.push('地图模块缺少底图')
  for (const key of Object.keys(rules.variables ?? {}))
    if (rules.items?.[key]) errors.push('变量与道具同名 ' + key)
  for (const [key, v] of Object.entries(manifest.legacy?.variables ?? {}))
    if (!rules.variables?.[v]) errors.push('未声明旧档变量 ' + key)
  if (rules.items) needs('inventory')
  if (rules.variables) needs('variables')
  if (rules.achievements) {
    needs('achievements')
    unique(
      rules.achievements.map((a) => a.id),
      '成就',
    )
  }
  for (const [id, v] of Object.entries(rules.variables ?? {})) {
    if (
      (v.min !== undefined || v.max !== undefined) &&
      (typeof v.initial !== 'number' ||
        v.initial < (v.min ?? -Infinity) ||
        v.initial > (v.max ?? Infinity))
    )
      errors.push(id + ' 初始值越界')
  }
  for (const rule of rules.endings ?? []) {
    needs('endings')
    testRule(rule.when, '结局')
    if (rule.ending.epilogue) check(rule.ending.epilogue, '尾声')
  }
  for (const a of rules.achievements ?? []) testRule(a.when, a.id)
  for (const e of entities) {
    testRule(e.unlock, e.id)
    let previous = e.since
    for (const revision of e.revisions ?? []) {
      if (previous && revision.since < previous) errors.push(e.id + ' 词条修订日期顺序有误')
      previous = revision.since
    }
    for (const id of e.nodes ?? []) check(id, e.id)
    for (const id of [...(e.related ?? []), ...(e.revisions?.flatMap((r) => r.related ?? []) ?? [])])
      related(id, e.id)
  }
  const graph = new Map<string, string[]>()
  for (const n of nodes) {
    const dest: string[] = []
    if (n.choices?.length) needs('branching')
    if (n.audio) needs('audio')
    for (const c of n.choices ?? []) {
      testRule(c.when, n.id)
      c.effects?.forEach((e) => checkEvent(e, n.id))
      dest.push(c.to)
    }
    if (n.puzzle) {
      needs('puzzles')
      needs('branching')
      testRule(n.puzzle.when, n.id)
      dest.push(n.puzzle.to)
    }
    n.enter?.forEach((e) => checkEvent(e, n.id))
    if (n.ending) {
      needs('endings')
      if (dest.length) errors.push(n.id + ' 结局与普通出口冲突')
      if (n.ending.epilogue) dest.push(n.ending.epilogue)
    }
    for (const id of dest) check(id, n.id)
    if (!n.reference && manifest.features.includes('branching') && !dest.length && !n.ending)
      warnings.push(n.id + ' 无出口 ' + (n.pending ?? '需核查'))
    if (dest.includes(n.id)) warnings.push(n.id + ' 自循环')
    graph.set(n.id, dest)
  }
  errors.push(...checkReading(book, graph))
  const unreachable: string[] = []
  const seen = new Set([manifest.start])
  if (manifest.features.includes('branching')) {
    for (const id of seen) for (const d of graph.get(id) ?? []) seen.add(d)
    for (const n of nodes)
      if (!seen.has(n.id) && !n.reference) {
        unreachable.push(n.id)
        warnings.push(n.id + ' 无结构路径')
      }
  }
  return { errors: [...new Set(errors)], warnings, graph, unreachable }
}

export function loadBook(input: unknown) {
  const book = bookSchema.parse(input)
  const { errors } = analyze(book)
  if (errors.length) throw new Error(errors.join('\n'))
  return book
}
