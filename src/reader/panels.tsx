import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Trash2,
  Pencil,
  Download,
  Copy,
  Bookmark,
  FilePenLine,
} from 'lucide-react'
import type { Book, Entity, Manifest, StoryNode } from '../format/model'
import type { Session } from '../core/engine'
import type { Save, StoredSave } from '../core/saves'
import { asset, download, exportSave, backups, prefix, type Mark, type Panel } from './storage'
import { reading, type Relation } from '../format/reading'
import { buildIndex, normalize, searchEntities, connections } from '../knowledge'
type Scope = {
  book: Book
  s: Session
  entities: Entity[]
  inspect: (id: string, at?: number, locator?: Mark['locator']) => void
  label: (n: StoryNode) => string
  term: (id: string) => void
  zoom: (url: string, title: string) => void
}

export function Library({
  catalog,
  current,
  choose,
}: {
  catalog: Manifest[]
  current: string
  choose: (id: string) => void
}) {
  return (
    <div className="shelf">
      {catalog.map((m) => (
        <button key={m.id} onClick={() => choose(m.id)}>
          <span aria-hidden="true" className="spine" style={{ backgroundColor: m.style?.accent }}>
            {m.cover ? <img src={asset(m, m.cover)} alt="" /> : m.title}
          </span>
          <span>
            <strong>{m.title}</strong>
            <small>{m.author}</small>
            <small>
              {current === m.id
                ? '正在阅读'
                : m.features.includes('branching')
                  ? '互动作品'
                  : '线性读物'}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}
export function Slots({
  book,
  auto,
  values,
  paused,
  set,
  load,
  restart,
  notify,
}: {
  book: Book
  auto: () => Save
  values: StoredSave[]
  paused: boolean
  set: (v: StoredSave[]) => void
  load: (s: unknown) => void
  restart: () => void
  notify: (v: string) => void
}) {
  const current = auto()
  const key = prefix(book.manifest, current.session.mode) + 'auto'
  const originals = backups(key)
  function original(id: string) {
    try {
      const raw = localStorage.getItem(id)
      if (raw === null) throw Error()
      download(
        current.book + '-' + current.session.mode + '-original-' + id.split(':').pop() + '.json',
        raw,
      )
    } catch {
      message('原档暂时无法读取。')
    }
  }
  const [name, rename] = useState('')
  const [error, message] = useState('')
  return (
    <>
      <h3>
        {current.session.mode === 'story' ? '原书模式' : '自由探索'} ·{' '}
        {paused ? '自动保存已暂停' : '自动保存'}
      </h3>
      {paused && (
        <aside>
          无法自动升级，已保护原档。可导出原档，或导入有效存档后恢复自动保存。
          <button onClick={() => original(key)}>导出受保护原档</button>
        </aside>
      )}
      <p>
        {book.manifest.title} / {current.session.id}
        <small>
          作品 {book.manifest.version} · 存档格式 {current.version}
        </small>
      </p>
      <div className="row">
        <button onClick={() => exportSave(auto())}>导出当前进度</button>
        <label className="file">
          导入存档
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              e.target.value = ''
              try {
                message('')
                load(JSON.parse(await file.text()))
              } catch {
                message('文件不是有效的 JSON，原档未变。')
              }
            }}
          />
        </label>
      </div>
      {error && <aside>{error}</aside>}
      {!!originals.length && (
        <details className="backups">
          <summary>升级前原档（{originals.length}）</summary>
          {originals.map((id) => (
            <div className="row" key={id}>
              <button onClick={() => original(id)}>
                <Download />
                导出原档
              </button>
              <small>{new Date(Number(id.split(':').pop())).toLocaleString()}</small>
            </div>
          ))}
          <small>保存了升级前的原始文件，供旧版阅读器使用。恢复手动档时原槽位保留。</small>
        </details>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          set([{ ...auto(), name: name.trim() || '存档 ' + (values.length + 1) }, ...values])
          rename('')
        }}
      >
        <input
          aria-label="存档名称"
          placeholder="给这次进度取个名字"
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button className="primary">手动存档</button>
      </form>
      {values.map((r, i) => (
        <section key={i} className="record">
          <h3>{r.name}</h3>
          <small>
            {r.session.id} · {new Date(r.updated).toLocaleString()} · 作品 {String(r.edition)} / 格式{' '}
            {String(r.version)}
          </small>
          <div className="row">
            <button onClick={() => load(r)}>恢复</button>
            <button
              aria-label="重命名存档"
              onClick={() => {
                const name = prompt('存档名称', r.name)
                if (name?.trim()) set(values.map((v) => (v === r ? { ...v, name } : v)))
              }}
            >
              <Pencil />
            </button>
            <button
              aria-label="复制存档"
              onClick={() => set([...values, { ...r, name: r.name + ' 副本' }])}
            >
              <Copy />
            </button>
            <button aria-label="导出存档" onClick={() => exportSave(r)}>
              <Download />
            </button>
            <button
              aria-label="删除存档"
              onClick={() => {
                if (confirm('删除这份手动存档？')) {
                  set(values.filter((v) => v !== r))
                  notify('已删除存档')
                }
              }}
            >
              <Trash2 />
            </button>
          </div>
        </section>
      ))}
      <button className="link" onClick={restart}>
        重新开始
      </button>
    </>
  )
}
export function Notes({
  book,
  marks,
  update,
  inspect,
  label,
}: Scope & { marks: Mark[]; update: (n: Mark[]) => void }) {
  const [filter, set] = useState('全部')
  const nodes = new Map(book.nodes.map((n) => [n.id, n]))
  function exportNotes(format: string) {
    const value = marks
      .map(
        (b) =>
          '## ' +
          (nodes.get(b.node)?.title ?? b.node) +
          ' · ' +
          new Date(b.created).toLocaleDateString() +
          '\n\n' +
          (b.quote ? '> ' + b.quote + '\n\n' : '') +
          b.note,
      )
      .join('\n\n')
    download(
      book.manifest.id + '-notes.' + format,
      format === 'json' ? JSON.stringify(marks, null, 2) : value,
    )
  }
  return (
    <>
      {book.manifest.features.includes('notes') && (
        <div className="row">
          {['全部', '书签', '划线'].map((v) => (
            <button key={v} aria-pressed={filter === v} onClick={() => set(v)}>
              {v}
            </button>
          ))}
        </div>
      )}
      {!marks.length && (
        <p>
          读到想留下的地方，点顶部书签
          {book.manifest.features.includes('notes') && '，或选中段落中的文字'}。
        </p>
      )}
      {marks
        .filter((b) => filter === '全部' || !!b.quote === (filter === '划线'))
        .map((b) => {
          const n = nodes.get(b.node)
          return (
            <section key={b.id} className="record">
              <button
                className="listItem"
                disabled={!n}
                onClick={() => inspect(b.node, b.position, b.locator)}
              >
                {b.quote ? <FilePenLine /> : <Bookmark />}
                {n ? label(n) : b.node} {n?.date}
                <small>{new Date(b.created).toLocaleDateString()}</small>
              </button>
              {b.quote && (
                <p>
                  <mark className={'mark-' + b.color}>{b.quote}</mark>
                </p>
              )}
              <p>{b.note}</p>
              <div className="row">
                {book.manifest.features.includes('notes') && (
                  <button
                    onClick={() => {
                      const note = prompt('编辑备注', b.note)
                      if (note !== null) update(marks.map((x) => (x === b ? { ...x, note } : x)))
                    }}
                  >
                    <Pencil />
                    备注
                  </button>
                )}
                <button onClick={() => update(marks.filter((x) => x !== b))}>
                  <Trash2 />
                  删除
                </button>
              </div>
            </section>
          )
        })}
      {!!marks.length && (
        <div className="row">
          <button onClick={() => exportNotes('md')}>导出 Markdown</button>
          <button onClick={() => exportNotes('json')}>导出 JSON</button>
        </div>
      )}
    </>
  )
}
export function Journey({
  book,
  s,
  readCount,
  inspect,
  label,
  rewind,
  entities,
}: Scope & { readCount: number; rewind: (i: number) => void }) {
  const [view, set] = useState('阅读顺序')
  const nodes = new Map(book.nodes.map((n) => [n.id, n]))
  const steps = s.history.map((h, i) => ({ ...h, i, node: nodes.get(h.frame.id)! }))
  if (view === '日期顺序') steps.sort((a, b) => (a.frame.time ?? '~').localeCompare(b.frame.time ?? '~'))
  const interactive = book.manifest.features.includes('branching')
  const tags = [...new Set(s.history.map((h) => h.tag).filter(Boolean))]
  return (
    <>
      <p>
        已读 {s.visited.filter((id) => !nodes.get(id)?.reference).length} /{' '}
        {book.nodes.filter((n) => !n.reference).length} {interactive ? '节' : '章'}
        {book.entities.length > 0 && ' 查阅 ' + readCount + ' 条'}
        {s.unlocked.length > 0 && ' 解锁 ' + s.unlocked.length + ' 个结局'}
      </p>
      {s.ending && <p>{s.ending.title}</p>}
      {s.ending && tags.length > 0 && (
        <p>
          本次路线选择 · {tags.join('、')}。{book.manifest.style?.routeNote}
        </p>
      )}
      {Object.entries(s.values).map(([k, v]) => (
        <p key={k}>
          {book.rules.variables?.[k]?.label} {String(v)}
        </p>
      ))}
      {s.inventory.map((id) => (
        <details key={id}>
          <summary>{book.rules.items?.[id]?.label}</summary>
          <p>{book.rules.items?.[id]?.description}</p>
          <small>
            {(() => {
              const acquired = s.history
                .slice()
                .reverse()
                .find((h) => h.changes.some((c) => c.key === id && c.after === true))?.frame
              return acquired
                ? '获得于 ' +
                    label(nodes.get(acquired.id)!) +
                    (acquired.time ? ' · ' + acquired.time : '')
                : '来自旧档'
            })()}
          </small>
        </details>
      ))}
      {s.achievements.map((id) => (
        <p key={id}>{book.rules.achievements?.find((a) => a.id === id)?.title}</p>
      ))}
      {interactive && (
        <div className="row">
          {[
            '阅读顺序',
            ...(book.manifest.features.includes('timeline') ? ['日期顺序'] : []),
            '分支图',
          ].map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => set(v)}>
              {v}
            </button>
          ))}
        </div>
      )}
      {view === '分支图' ? (
        <div className="tree">
          {steps.map(({ i, node }) => (
            <div className="branch" key={i}>
              <button onClick={() => inspect(node.id)}>{label(node)}</button>
              {(node.choices?.length ?? 0) > 1 && <small>另有 {node.choices!.length - 1} 条分支</small>}
            </div>
          ))}
        </div>
      ) : (
        steps.map(({ i, frame, node, choice, changes }) => {
          const people = entities.filter(
            (e) => e.nodes?.includes(node.id) && ['事件', '人物'].includes(e.type),
          )
          return (
            <section className="record" key={i}>
              <small>
                第 {i + 1} 步 {node.date ?? frame.time}
              </small>
              {choice && <p>{choice}</p>}
              <button className="listItem" onClick={() => inspect(frame.id)}>
                {label(node)}
                <ChevronRight />
              </button>
              {changes.map((c, k) => (
                <small key={k}>
                  {c.reason} · {book.rules.items?.[c.key]?.label ?? book.rules.variables?.[c.key]?.label}{' '}
                  {String(c.before)} → {String(c.after)}
                </small>
              ))}
              {people.length > 0 && <small>{people.map((p) => p.name).join(' · ')}</small>}
              {s.mode === 'explore' && (
                <button className="link" onClick={() => rewind(i)}>
                  从此处继续
                </button>
              )}
            </section>
          )
        })
      )}
    </>
  )
}

export function Gallery({ book, s, full, zoom, mapOnly }: Scope & { full: boolean; mapOnly?: boolean }) {
  const [kind, set] = useState('全部')
  const pictures = book.nodes
    .filter((n) => full || s.visited.includes(n.id) || !book.manifest.features.includes('branching'))
    .flatMap((n) => n.images ?? [])
  if (mapOnly)
    return (
      <>
        {pictures
          .filter((p) => p.category === '地图' && p.src !== book.manifest.map?.image)
          .map((p) => (
            <figure key={p.src}>
              <button className="plate" onClick={() => zoom(asset(book.manifest, p.src), p.caption)}>
                <img src={asset(book.manifest, p.src)} alt={p.caption} />
              </button>
              <figcaption>{p.caption}</figcaption>
            </figure>
          ))}
      </>
    )
  return (
    <>
      <p>
        {full ? '全部插图' : '已读图版'} · {pictures.length} 幅
      </p>
      <div className="row">
        {['全部', ...new Set(pictures.map((p) => p.category ?? '其他'))].map((v) => (
          <button key={v} aria-pressed={v === kind} onClick={() => set(v)}>
            {v}
          </button>
        ))}
      </div>
      {pictures
        .filter((p) => kind === '全部' || (p.category ?? '其他') === kind)
        .map((p) => (
          <figure key={p.src}>
            <button className="plate" onClick={() => zoom(asset(book.manifest, p.src), p.caption)}>
              <img src={asset(book.manifest, p.src)} alt={p.caption} loading="lazy" />
            </button>
            <figcaption>
              {p.caption}
              <small>{p.credit}</small>
            </figcaption>
          </figure>
        ))}
    </>
  )
}

export function Knowledge({
  book,
  s,
  node,
  entities,
  term,
  inspect,
  label,
  zoom,
  panel,
  detail,
  query,
  setQuery,
  full,
  open,
}: Scope & {
  node: StoryNode
  panel: Panel
  detail?: string
  query: string
  setQuery: (v: string) => void
  full: boolean
  open: (p: Panel) => void
}) {
  const [filter, set] = useState('全部')
  const [period, chooseYear] = useState('')
  const [subject, focusOn] = useState('')
  const [kind, pickKind] = useState('')
  const [limit, more] = useState(30)
  const m = book.manifest
  const entry = entities.find((e) => e.id === detail)
  const visited = (n: StoryNode) => s.visited.includes(n.id) || !m.features.includes('branching')
  const index = useMemo(() => buildIndex(entities), [entities])
  const ties = connections(book, entities, s.time, full)
  const lookup = new Map(entities.map((e) => [e.id, e]))
  const byId = new Map(book.nodes.map((n) => [n.id, n]))
  const here = useMemo(() => new Set(index.find(node.body).map((h) => h.entity.id)), [index, node.body])
  const appears = (e: Entity) => e.nodes?.includes(node.id) || here.has(e.id)
  const mentioned = (e: Entity) => e.nodes?.some((id) => s.visited.includes(id))
  const through = (r: Relation, id: string) => r.left === id || r.right === id
  const evidence = (r: Relation) => {
    const source = byId.get(r.node)!
    return (
      <article className="evidence" key={[r.left, r.right, r.since].join(':')}>
        <div className="tie">
          <button onClick={() => term(r.left)}>{lookup.get(r.left)?.name}</button>
          <span>{r.kind}</span>
          <button onClick={() => term(r.right)}>{lookup.get(r.right)?.name}</button>
        </div>
        <p>{r.note}</p>
        <small>
          {r.since}{' '}
          {visited(source) ? (
            <button className="textRef" onClick={() => inspect(source.id)}>
              回顾 {label(source)} ↗
            </button>
          ) : (
            '据' + label(source)
          )}
        </small>
      </article>
    )
  }
  const links = (e: Entity) => {
    const ids = new Set([...(e.related ?? []), ...index.find(e.description).map((h) => h.entity.id)])
    return entities.filter((x) => x !== e && (ids.has(x.id) || x.related?.includes(e.id)))
  }
  const row = (e: Entity) => (
    <button className="listItem" key={e.id} onClick={() => term(e.id)}>
      <span>
        {e.name}
        <small>{e.aliases?.[0]}</small>
      </span>
      <small>{e.type}</small>
      <ChevronRight />
    </button>
  )
  const references = (e: Entity) =>
    book.nodes.filter(
      (n) =>
        visited(n) &&
        (e.nodes?.includes(n.id) || index.find(n.body).some((hit) => hit.entity.id === e.id)),
    )
  if (entry) {
    const history = links(entry)
      .filter((e) => e.type === '事件')
      .sort((a, b) => (a.since ?? '').localeCompare(b.since ?? ''))
    const related = links(entry).filter((e) => e.type !== '事件')
    const notes = ties.filter((r) => through(r, entry.id))
    const pages = references(entry)
    return (
      <section className="entry" key={entry.id}>
        <small>
          {entry.type}
          {entry.type === '事件' && entry.since ? '　' + entry.since : ''}
        </small>
        <h2>{entry.name}</h2>
        <small>{entry.aliases?.join(' · ')}</small>
        {entry.portrait && (
          <button
            className="portraitButton"
            aria-label="放大人物图"
            onClick={() => zoom(asset(m, entry.portrait!), entry.name)}
          >
            <img className="portrait" src={asset(m, entry.portrait)} alt={entry.name} />
          </button>
        )}
        <p>{entry.description}</p>
        <small>
          {entry.source.url ? (
            <a href={entry.source.url} rel="noreferrer" target="_blank">
              {entry.source.label}
            </a>
          ) : (
            entry.source.label
          )}
        </small>
        {entry.revisions?.map(
          (r) =>
            r.source && (
              <small key={r.since}>
                {r.source.url ? (
                  <a href={r.source.url} target="_blank" rel="noreferrer">
                    {r.source.label}
                  </a>
                ) : (
                  r.source.label
                )}
              </small>
            ),
        )}
        {!!notes.length && (
          <>
            <h3>关系与立场</h3>
            {notes.map(evidence)}
          </>
        )}
        {!!history.length && (
          <>
            <h3>相关事件</h3>
            {history.map((e) => (
              <button key={e.id} className="listItem" onClick={() => term(e.id)}>
                <small>{e.since}</small>
                {e.name}
                <ChevronRight />
              </button>
            ))}
          </>
        )}
        {!!related.length && (
          <>
            <h3>相关词条</h3>
            {related.map(row)}
          </>
        )}
        {(entry.position || entry.type === '地点') && m.features.includes('map') && (
          <button className="link" onClick={() => open('地图')}>
            查看地图与地点索引
          </button>
        )}
        {!!pages.length && <h3>已读出处 · {pages.length}</h3>}
        {pages.map((n) => (
          <button className="listItem" key={n.id} onClick={() => inspect(n.id)}>
            回顾 {label(n)}
            <ChevronRight />
          </button>
        ))}
      </section>
    )
  }
  const found = searchEntities(entities, query)
  const text = normalize(query)
  const results =
    panel === '搜索' && text
      ? book.nodes.filter(
          (n) =>
            normalize(n.body).includes(text) ||
            n.id === query ||
            normalize(n.title ?? '').includes(text),
        )
      : []
  const types = ['全部', ...new Set(entities.map((e) => e.type))]
  if (panel === '章节速览')
    return (
      <>
        <h3>{label(node)}</h3>
        {entities.filter((e) => here.has(e.id) || e.nodes?.includes(node.id)).map(row)}
        <button className="link" onClick={() => open('知识库')}>
          全部可见词条 <ArrowRight />
        </button>
        {Object.entries(s.values).map(([k, v]) => (
          <p key={k}>
            {book.rules.variables?.[k]?.label} {String(v)}
          </p>
        ))}
        {s.inventory.map((id) => (
          <small key={id}>{book.rules.items?.[id]?.label}</small>
        ))}
        <button className="link" onClick={() => open('阅读历程')}>
          阅读历程 <ArrowRight />
        </button>
      </>
    )
  if (panel === '人物图鉴') {
    const people = found
      .filter((e) => e.type === '人物')
      .filter((e) => filter === '全部' || (filter === '本节' ? appears(e) : mentioned(e)))
      .sort((a, b) => (query ? 0 : Number(appears(b)) - Number(appears(a))))
    return (
      <>
        <button className="link" onClick={() => open('知识库')}>
          返回知识库
        </button>
        <input
          type="search"
          aria-label="查找人物"
          placeholder="查找姓名、别名或介绍"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="row">
          {['全部', '本节', '已读相关'].map((v) => (
            <button key={v} onClick={() => set(v)} aria-pressed={v === filter}>
              {v}
            </button>
          ))}
        </div>
        <small>
          {full ? '完整资料' : s.time ? '资料截至 ' + s.time : '开篇资料'} · {people.length} 位人物
        </small>
        {!people.length && <p>当前资料中没有匹配的人物。</p>}
        {people.map((e) => (
          <button className="personRow" key={e.id} onClick={() => term(e.id)}>
            {e.portrait ? (
              <img src={asset(m, e.portrait)} loading="lazy" alt="" />
            ) : (
              <i aria-hidden="true">{e.name[0]}</i>
            )}
            <span>
              <strong>{e.name}</strong>
              {appears(e) && <em className="hereTag">本节</em>}
              <small>{e.aliases?.[0]}</small>
              <span>{e.description.split('。')[0]}。</span>
            </span>
            <ChevronRight />
          </button>
        ))}
      </>
    )
  }
  if (panel === '时间轴') {
    const events = entities
      .filter((e) => e.type === '事件')
      .sort((a, b) => (a.since ?? '').localeCompare(b.since ?? ''))
    const years = [...new Set(events.flatMap((e) => (e.since ? [e.since.slice(0, 4)] : [])))]
    const selected = events.filter(
      (e) => (!period || e.since?.startsWith(period)) && (filter === '全部' || mentioned(e)),
    )
    return (
      <>
        <button className="link" onClick={() => open('知识库')}>
          返回知识库
        </button>
        <h3>事件年表</h3>
        <small>
          {full ? '完整资料' : s.time ? '资料截至 ' + s.time : '尚未读到有日期的章节'} ·{' '}
          {selected.length} 个事件
        </small>
        <div className="row">
          <select aria-label="选择年份" value={period} onChange={(e) => chooseYear(e.target.value)}>
            <option value="">全部年份</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
          <button
            aria-pressed={filter !== '全部'}
            onClick={() => set(filter === '全部' ? '已读' : '全部')}
          >
            只看已读相关
          </button>
        </div>
        {!selected.length && <p>当前范围内暂无事件。可切换年份，或在阅读设置中打开完整资料。</p>}
        {selected.map((e) => (
          <section key={e.id} className="record timelineEvent">
            <small>
              {e.since}
              {e.nodes?.includes(node.id) ? ' · 本节相关' : mentioned(e) ? ' · 已读相关章节' : ''}
            </small>
            <button className="eventTitle" onClick={() => term(e.id)}>
              {e.name}
              <ChevronRight />
            </button>
            <p>{e.description}</p>
            <div className="refLinks">
              {links(e)
                .filter((x) => x.type === '人物' || x.type === m.style?.compareType)
                .map((x) => (
                  <button key={x.id} onClick={() => term(x.id)}>
                    {x.name}
                  </button>
                ))}
              {e.nodes
                ?.filter((id) => s.visited.includes(id))
                .map((id) => (
                  <button key={id} onClick={() => inspect(id)}>
                    回顾 {label(byId.get(id)!)} ↗
                  </button>
                ))}
            </div>
          </section>
        ))}
        <button className="link" onClick={() => open('阅读历程')}>
          查看我的阅读历程
        </button>
      </>
    )
  }
  if (panel === '地图' && m.map)
    return (
      <>
        <figure>
          <button className="plate" onClick={() => zoom(asset(m, m.map!.image), m.map!.caption)}>
            <img src={asset(m, m.map.image)} alt={m.map.caption} />
          </button>
          <figcaption>{m.map.caption}</figcaption>
        </figure>
        <Gallery
          book={book}
          entities={entities}
          s={s}
          label={label}
          zoom={zoom}
          inspect={inspect}
          term={term}
          full={full}
          mapOnly
        />
        {entities.filter((e) => e.type === '地点' || e.position).map(row)}
      </>
    )
  if (panel === '关系' && reading(m)?.relations) {
    const choices = entities.filter((e) => ties.some((r) => through(r, e.id)))
    const kinds = [...new Set(ties.map((r) => r.kind))]
    const subset = ties.filter((r) => (!subject || through(r, subject)) && (!kind || r.kind === kind))
    const groups = entities.filter((e) => e.type === m.style?.compareType)
    return (
      <>
        <button className="link" onClick={() => open('知识库')}>
          返回知识库
        </button>
        <h3>{m.style?.compareType ?? '人物'}关系</h3>
        <small>
          {full ? '完整资料' : s.time ? '截至 ' + s.time : '开篇资料'} · {subset.length}{' '}
          条记录，按发生时间排列
        </small>
        <div className="row relationSelect">
          <select aria-label="选择关系对象" value={subject} onChange={(e) => focusOn(e.target.value)}>
            <option value="">所有对象</option>
            {choices.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <select aria-label="选择关系类型" value={kind} onChange={(e) => pickKind(e.target.value)}>
            <option value="">全部关系</option>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {groups.length > 0 && (
          <details>
            <summary>{m.style?.compareType}主张对照</summary>
            {groups.map((g) => (
              <div className="record" key={g.id}>
                <button className="link" onClick={() => term(g.id)}>
                  {g.name} ↗
                </button>
                <p>{g.description}</p>
              </div>
            ))}
          </details>
        )}
        {!subset.length && <p>当前范围内没有关系记录。可以更换筛选条件，或继续阅读。</p>}
        {subset.map(evidence)}
      </>
    )
  }
  if (panel === '关系')
    return (
      <>
        <p>点击名称查阅资料。连线表示当前可见的词条关联。</p>
        {m.style?.compareType && entities.some((e) => e.type === m.style?.compareType) && (
          <details>
            <summary>{m.style.compareType}对照</summary>
            <table>
              <tbody>
                {entities
                  .filter((e) => e.type === m.style?.compareType)
                  .map((e) => (
                    <tr key={e.id}>
                      <th>
                        <button onClick={() => term(e.id)}>{e.name}</button>
                      </th>
                      <td>{e.description}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </details>
        )}
        {entities
          .filter((e) => e.related?.some((id) => entities.some((x) => x.id === id)))
          .map((e) => (
            <div className="relation" key={e.id}>
              <button onClick={() => term(e.id)}>{e.name}</button>
              <div>
                {entities
                  .filter((x) => e.related?.includes(x.id))
                  .map((v) => (
                    <button key={v.id} onClick={() => term(v.id)}>
                      {v.name}
                    </button>
                  ))}
              </div>
            </div>
          ))}
      </>
    )
  const filtered = found.filter((e) => filter === '全部' || e.type === filter)
  return (
    <>
      {panel === '知识库' && (
        <div className="row">
          {m.features.includes('characters') && (
            <button onClick={() => open('人物图鉴')}>人物图鉴</button>
          )}
          {m.features.includes('timeline') && <button onClick={() => open('时间轴')}>时间轴</button>}
          {m.features.includes('relationships') && <button onClick={() => open('关系')}>关系图</button>}
          {m.features.includes('map') && m.map && <button onClick={() => open('地图')}>地图</button>}
        </div>
      )}
      <input
        autoFocus
        type="search"
        aria-label="搜索内容"
        placeholder={panel === '搜索' ? '搜索正文、章节或词条' : '搜索词条或别名'}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          more(30)
        }}
      />
      {panel === '知识库' && (
        <div className="row">
          {types.map((v) => (
            <button key={v} aria-pressed={v === filter} onClick={() => set(v)}>
              {v}
            </button>
          ))}
        </div>
      )}
      {!!entities.length && (
        <>
          <h3>知识条目 · {filtered.length}</h3>
          {!filtered.length && <p>当前资料没有匹配的词条，可尝试别名或更短的关键词。</p>}
          {filtered.slice(0, query && panel === '搜索' ? 6 : limit).map(row)}
          {panel === '知识库' && filtered.length > limit && (
            <button className="link" onClick={() => more(limit + 30)}>
              显示更多
            </button>
          )}
        </>
      )}
      {panel === '搜索' && text && (
        <>
          <h3>全文 · {results.length}</h3>
          {results.slice(0, limit).map((n) => {
            const idx = Math.max(0, n.body.indexOf(query))
            return (
              <button
                className="listItem"
                key={n.id}
                disabled={!visited(n) && s.mode === 'story'}
                onClick={() => inspect(n.id)}
              >
                <span>
                  {visited(n) || full ? label(n) : '未读章节'}
                  <small>
                    {visited(n) || full
                      ? '…' + n.body.slice(Math.max(0, idx - 14), idx + 42) + '…'
                      : '正文已隐藏'}
                  </small>
                </span>
              </button>
            )
          })}
          {results.length > limit && (
            <button className="link" onClick={() => more(limit + 30)}>
              显示更多
            </button>
          )}
        </>
      )}
    </>
  )
}
