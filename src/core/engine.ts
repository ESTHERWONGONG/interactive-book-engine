import type { Book, Choice, Ending, Event, Rule, StoryNode, Value } from '../format/model.ts'

export type Change = { key: string; before: Value; after: Value; reason: string; node: string }
export type Frame = {
  id: string
  values: Record<string, Value>
  inventory: string[]
  flags: string[]
  fired: string[]
  achievements: string[]
  time?: string
  ending?: Ending
}
export type Step = { frame: Frame; changes: Change[]; choice?: string; tag?: string }
export type Session = Frame & {
  history: Step[]
  visited: string[]
  mode: 'story' | 'explore'
  unlocked: string[]
}
export type Plugin = { afterStep: (step: Readonly<Step>) => void }

export function matches(rule: Rule | undefined, s: Session, from = s.history.at(-2)?.frame.id): boolean {
  if (!rule) return true
  if ('all' in rule) return rule.all.every((r) => matches(r, s, from))
  if ('any' in rule) return rule.any.some((r) => matches(r, s, from))
  if ('not' in rule) return !matches(rule.not, s, from)
  if ('item' in rule) return s.inventory.includes(rule.item)
  if ('visited' in rule) return s.visited.includes(rule.visited)
  if ('flag' in rule) return s.flags.includes(rule.flag)
  if ('from' in rule) return from === rule.from
  const x = s.values[rule.variable],
    y = rule.value
  switch (rule.op) {
    case 'eq':
      return x === y
    case 'ne':
      return x !== y
    case 'lt':
      return x < y
    case 'lte':
      return x <= y
    case 'gt':
      return x > y
    case 'gte':
      return x >= y
  }
}
function remember(list: string[], id: string) {
  if (!list.includes(id)) list.push(id)
}
export function snapshot(s: Session): Frame {
  const { id, values, inventory, flags, fired, achievements, time, ending } = s
  return structuredClone({ id, values, inventory, flags, fired, achievements, time, ending })
}
export function engine(book: Book, plugins: Plugin[] = []) {
  const index = new Map(book.nodes.map((n) => [n.id, n]))
  const interactive = book.manifest.features.includes('branching')
  const chapters = book.nodes.filter((n) => !n.reference)
  function get(id: string) {
    const node = index.get(id)
    if (!node) throw Error('找不到该章节，已保留原进度。')
    return node
  }
  function enter(previous: Session, node: StoryNode, choice?: Choice, epilogue = false): Session {
    const s: Session = {
      ...snapshot(previous),
      mode: previous.mode,
      history: previous.history.slice(),
      visited: previous.visited.slice(),
      unlocked: previous.unlocked.slice(),
    }
    const changes: Change[] = []
    function run({ once, when, reason, action: a }: Event, from?: string) {
      if ((once && s.fired.includes(once)) || !matches(when, s, from)) return
      if (once) remember(s.fired, once)
      if ('add' in a || 'set' in a) {
        const key = 'add' in a ? a.add : a.set
        const v = book.rules.variables![key]
        const before = s.values[key]
        let after = 'add' in a ? Number(before) + a.by : a.to
        if (typeof after === 'number')
          after = Math.max(v.min ?? -Infinity, Math.min(v.max ?? Infinity, after))
        if (typeof after === 'number' && !Number.isFinite(after))
          throw Error('变量超出范围，未变更进度。')
        s.values[key] = after
        changes.push({ key, before, after, reason, node: s.id })
      } else if ('flag' in a) remember(s.flags, a.flag)
      else {
        const key = 'give' in a ? a.give : a.take
        const before = s.inventory.includes(key)
        if ('give' in a) remember(s.inventory, key)
        else s.inventory = s.inventory.filter((id) => id !== key)
        if (before !== s.inventory.includes(key))
          changes.push({ key, before, after: !before, reason, node: s.id })
      }
    }
    const from = previous.history.length ? previous.id : undefined
    if (choice) choice.effects?.forEach((e) => run(e))
    const terminal = (via?: string) =>
      s.mode === 'story' ? book.rules.endings?.find((e) => matches(e.when, s, via))?.ending : undefined
    // A choice can end the route before the destination grants any rewards.
    const stopped = choice?.effects?.length ? terminal() : undefined
    if (stopped) {
      s.ending = stopped
    } else {
      s.id = node.id
      if (node.time) s.time = node.time
      if (!epilogue) {
        s.ending = undefined
        node.enter?.forEach((e) => run(e, from))
      }
      remember(s.visited, node.id)
      if (!epilogue) s.ending = terminal(from) ?? node.ending
    }
    if (s.ending) remember(s.unlocked, s.ending.id)
    for (const a of book.rules.achievements ?? [])
      if (matches(a.when, s, from)) remember(s.achievements, a.id)
    const step = { frame: snapshot(s), changes, choice: choice?.text, tag: choice?.tag }
    s.history.push(step)
    for (const plugin of plugins) plugin.afterStep(structuredClone(step))
    return s
  }
  function start(mode: Session['mode'] = 'story', unlocked: string[] = []) {
    const values = Object.fromEntries(
      Object.entries(book.rules.variables ?? {}).map(([id, v]) => [id, v.initial]),
    )
    const id = book.manifest.start
    return enter(
      {
        id,
        values,
        mode,
        history: [],
        visited: [],
        inventory: [],
        flags: [],
        fired: [],
        achievements: [],
        unlocked,
      },
      get(id),
    )
  }
  function choices(s: Session): Choice[] {
    if (s.ending)
      return s.ending.epilogue && s.ending.epilogue !== s.id
        ? [{ text: '阅读尾声', to: s.ending.epilogue }]
        : []
    if (!interactive) {
      const next = chapters[chapters.findIndex((n) => n.id === s.id) + 1]
      return next ? [{ text: '下一章', to: next.id }] : []
    }
    return (get(s.id).choices ?? []).filter((c) => matches(c.when, s))
  }
  function choose(s: Session, position: number) {
    const c = choices(s)[position]
    if (!c) throw Error('该选项已不可用。')
    return enter(s, get(c.to), c, !!s.ending)
  }
  function solve(s: Session, answer: string) {
    const p = get(s.id).puzzle
    if (s.ending || !p || !matches(p.when, s)) throw Error('线索不足。')
    if (p.answer.normalize('NFKC').trim() !== answer.normalize('NFKC').trim())
      throw Error('答案不符，请再试一次。')
    return enter(s, get(p.to), { text: p.prompt, to: p.to })
  }
  function jump(s: Session, id: string) {
    if (interactive && s.mode !== 'explore') throw Error('请按剧情指引前进。')
    const n = get(id)
    if (n.reference) throw Error('附录仅供查阅。')
    return enter(s, n)
  }
  function rewind(s: Session, i: number) {
    if (s.mode !== 'explore' || !s.history[i]) throw Error('无法回到该决策点。')
    const history = s.history.slice(0, i + 1)
    return {
      // JSON omits undefined frame fields. Carry only cross-route metadata so
      // an ending or time from a later step cannot leak into the restored one.
      mode: s.mode,
      unlocked: s.unlocked.slice(),
      ...structuredClone(history[i].frame),
      history,
      visited: [...new Set(history.map((h) => h.frame.id))],
    }
  }
  // Read only. Retain the source index even after unavailable options are filtered out.
  function inspect(s: Session) {
    const node = get(s.id)
    const exits = (node.choices ?? []).map((c, index) => ({
      index,
      to: c.to,
      when: c.when,
      enabled: !s.ending && matches(c.when, s),
    }))
    const puzzle = node.puzzle && {
      when: node.puzzle.when,
      enabled: !s.ending && matches(node.puzzle.when, s),
    }
    const blocked =
      interactive &&
      !s.ending &&
      !node.pending &&
      !node.reference &&
      !exits.some((e) => e.enabled) &&
      !puzzle?.enabled
    return structuredClone({
      node: node.id,
      source: node.source,
      from: s.history.at(-2)?.frame.id,
      exits,
      puzzle,
      blocked,
      pending: node.pending,
      ending: s.ending?.id,
      changes: s.history.at(-1)?.changes ?? [],
    })
  }
  return { start, get, choices, choose, solve, jump, rewind, chapters, inspect }
}
