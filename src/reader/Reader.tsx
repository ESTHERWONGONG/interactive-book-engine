import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  BookMarked,
  BookmarkCheck,
  ChevronRight,
  CircleHelp,
  Compass,
  FileText,
  FolderOpen,
  History,
  Image,
  LibraryBig,
  List,
  Maximize,
  Minimize,
  NotebookTabs,
  PanelRight,
  Play,
  Pause,
  Square,
  Search,
  SlidersHorizontal,
  X,
  Info,
  Map,
  Clock3,
  Network,
  Copy,
  Highlighter,
  NotebookPen,
} from 'lucide-react'
import { engine, type Session } from '../core/engine'
import { followPage, locate } from './position'
import { save, restore, migrateLegacy, type StoredSave, type Locator } from '../core/saves'
import { visibleEntities } from '../knowledge'
import type { Book, Feature, Manifest, StoryNode } from '../format/model'
import {
  asset,
  archives,
  guided,
  download,
  preserve,
  writeList,
  tab,
  type Archive,
  prefix,
  defaults,
  read,
  initial,
  persist,
  type Prefs,
  type Mark,
  type Panel,
} from './storage'
import { Settings, Drawer, Zoom } from './controls'
import { cueFor, reading } from '../format/reading'
import { useAmbience } from './useAmbience'
import { useNarration } from './useNarration'
import GameNodeView from '../components/GameNodeView'
import Cover from './Cover'
import { Library, Journey, Notes, Slots, Knowledge, Gallery } from './panels'

type Props = {
  book: Book
  catalog: Manifest[]
  mode: Session['mode']
  startReading: boolean
  switchBook: (id: string) => void
  switchMode: (mode: Session['mode']) => void
  switchLocale: (lang: string) => void
}
type Review = { id: string; position: number; locator?: Locator; cover: boolean }
export default function Reader(props: Props) {
  const key = prefix(props.book.manifest, props.mode)
  const [archive, ready] = useState<Archive>()
  useEffect(() => {
    let active = true
    archives(key, props.book).then((data) => {
      if (active) ready(data)
    })
    return () => {
      active = false
    }
  }, [key, props.book])
  return archive ? (
    <Pages {...props} archive={archive} />
  ) : (
    <main className="startup" aria-busy="true">
      正在打开书页…
    </main>
  )
}
function Pages({
  archive,
  book,
  catalog,
  mode,
  startReading,
  switchBook,
  switchMode,
  switchLocale,
}: Props & { archive: Archive }) {
  const m = book.manifest,
    key = prefix(m, mode),
    has = (f: Feature) => m.features.includes(f)
  const rt = useMemo(() => engine(book), [book])
  const [boot] = useState(() => initial(book, mode))
  const [s, set] = useState(boot.record.session)
  const [cover, setCover] = useState(() => !startReading && !(boot.resumed && tab('ibe:open') === key))
  useEffect(() => {
    tab('ibe:open', cover ? '' : key)
    if (!guided(m)) tab('ibe:mode:' + m.id, mode)
  }, [cover, key, m, mode])
  const [resumed, setResumed] = useState(boot.resumed)
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const saved = read<Partial<Prefs>>('ibe:prefs:' + m.id, {})
    // Earlier readers stored a placeholder zero even without an audio control.
    if (saved.motion === undefined && saved.music === 0) delete saved.music
    return { ...defaults, theme: m.theme, ...saved }
  })
  const [marks, setMarks] = useState(archive.marks)
  const [slots, setSlots] = useState(archive.slots)
  const [review, setReview] = useState<Review>()
  const [focus, setFocus] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [trail, setTrail] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [picture, setPicture] = useState<{ src: string; title: string }>()
  const [selection, select] = useState<Mark>()
  const [alert, notify] = useState(boot.message ?? '')
  const [known, setKnown] = useState<string[]>(() => read(key + 'known', []))
  const point = useRef(boot.record.locator)
  const position = useRef(boot.record.position)
  const [paused, pause] = useState(!!boot.blocked)
  const progress = useRef<HTMLDivElement>(null)
  const node = rt.get(review?.id ?? s.id)
  const voice = useNarration(!cover && has('narration') ? node.id : undefined, m.language, prefs.rate)
  const tour = guided(m) && mode === 'story' ? reading(m)?.tour : undefined
  const cue = tour && !review && !cover ? cueFor(tour, node.id) : undefined
  const sound = useAmbience(
    cue?.act.sound ? asset(m, cue.act.sound) : undefined,
    prefs.music,
    voice?.status === '暂停',
  )
  const entities = useMemo(
    () => visibleEntities(book, s, prefs.full || mode === 'explore'),
    [book, s, prefs.full, mode],
  )
  // Display extensions see a copy of the active view, never secrets or a mutable session.
  useEffect(() => {
    if (cover || !m.extensions?.['reader-events']) return
    const detail = structuredClone({
      version: 1,
      book: m.id,
      node: node.id,
      time: node.time,
      review: !!review,
      mode,
      visible: entities.map((e) => e.id),
      changes: review ? [] : (s.history.at(-1)?.changes ?? []),
    })
    window.dispatchEvent(new CustomEvent('ibe:page', { detail }))
    return () => {
      window.dispatchEvent(new CustomEvent('ibe:leave', { detail: { book: m.id, node: node.id } }))
    }
  }, [m, node, cover, s, review, entities, mode])
  useEffect(() => {
    if (cover || review) return
    const state = rt.inspect(s)
    if (state.blocked || state.pending)
      persist(key + 'diagnostic', { edition: m.version, mode, ...state })
  }, [rt, s, key, mode, m.version, cover, review])
  const linear = !has('branching')
  const order = rt.chapters.findIndex((n) => n.id === node.id)
  const label = (n: StoryNode) => n.title ?? '第 ' + n.id + ' ' + (m.style?.unit ?? '章')
  const nodeMarks = useMemo(() => marks.filter((b) => b.node === node.id), [marks, node.id])
  const bookmark = marks.find((b) => b.node === node.id && !b.quote)

  function store(dataKey: string, data: unknown) {
    if (!persist(dataKey, data)) notify('未能写入本机存储，建议导出进度。')
  }
  function open(p: Panel) {
    setTrail([])
    setQuery('')
    setPanel(p)
    select(undefined)
  }
  function close() {
    setPanel(undefined)
    setTrail([])
  }
  function term(id: string) {
    if (!known.includes(id)) {
      const next = [...known, id]
      store(key + 'known', next)
      setKnown(next)
    }
    setPanel(panel ?? '词条')
    setTrail([...trail, id])
    select(undefined)
  }
  function zoom(src: string, title: string) {
    setPicture({ src, title })
  }
  function settings(value: Prefs) {
    setPrefs(value)
    store('ibe:prefs:' + m.id, value)
  }
  function writeMarks(next: Mark[]) {
    setMarks(next)
    void writeList(key + 'marks', next).then((ok) => {
      if (!ok) notify('未能保存在本机，请导出笔记。')
    })
  }
  function writeSlots(next: StoredSave[]) {
    setSlots(next)
    void writeList(key + 'slots', next).then((ok) => {
      if (!ok) notify('本机空间不足，存档未写入。')
    })
  }
  function mark() {
    writeMarks(
      bookmark
        ? marks.filter((b) => b !== bookmark)
        : [
            ...marks,
            {
              id: crypto.randomUUID(),
              edition: m.version,
              node: node.id,
              position: window.scrollY,
              locator: locate(),
              note: '',
              created: Date.now(),
            },
          ],
    )
    notify(bookmark ? '已移除书签' : '已添加书签')
  }
  function navigate(next: Session, at = 0, locator?: Locator, resume = false) {
    point.current = locator
    position.current = at
    set(next)
    setReview(undefined)
    setCover(false)
    setResumed(true)
    close()
    select(undefined)
    if (!paused || resume) store(key + 'auto', save(book, next, at, undefined, locator))
  }
  function action(fn: () => Session) {
    try {
      navigate(fn())
    } catch (error) {
      const msg = error instanceof Error ? error.message : '无法前进，请重新载入存档。'
      notify(msg)
      store(key + 'diagnostic', { edition: m.version, mode, msg, ...rt.inspect(s) })
    }
  }
  function jump(id: string, at = 0) {
    if (!rt.get(id).reference && (linear || mode === 'explore')) navigate(rt.jump(s, id), at)
    else inspect(id, at)
  }
  function inspect(id: string, at = 0, locator?: Locator) {
    if (
      !linear &&
      mode === 'story' &&
      !s.visited.includes(id) &&
      !marks.some((mark) => mark.node === id) &&
      (!rt.get(id).reference || book.nodes.some((n) => n.ending?.epilogue === id))
    )
      return
    setReview({ id, position: at, locator, cover: review?.cover ?? cover })
    setCover(false)
    close()
  }
  function exitReview() {
    setCover(!!review?.cover)
    setReview(undefined)
    close()
  }
  function restart() {
    if (!s.ending && !confirm('重新开始会替换当前自动进度。手动存档和笔记将保留，继续吗？')) return
    navigate(rt.start(mode, s.unlocked))
  }
  function begin() {
    setCover(false)
    setResumed(true)
    if (!resumed && m.style?.guide && !read(key + 'guide', false)) {
      open('阅读指南')
      store(key + 'guide', true)
    }
  }
  function load(raw: unknown) {
    try {
      const record =
        raw && typeof raw === 'object' && 'currentId' in raw && mode === 'story'
          ? migrateLegacy(book, raw)
          : restore(book, raw, mode)
      if (paused) {
        const original = localStorage.getItem(key + 'auto')
        if (original !== null && !preserve(key + 'auto', original))
          throw Error('无法备份原档，请先释放本机空间')
        pause(false)
      }
      navigate(record.session, record.position, record.locator, true)
      notify('已恢复存档')
    } catch (e) {
      const why = e instanceof Error && e.name === 'Error' ? e.message : '请核对作品、模式和版本'
      notify('无法读取。' + why + '。原进度未变。')
    }
  }
  const pickText = useCallback(() => {
    const sel = window.getSelection()
    const quote = sel?.toString()
    if (!quote || !sel?.rangeCount) {
      select(undefined)
      return
    }
    const range = sel.getRangeAt(0)
    const find = (n: Node) =>
      (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>('[data-anchor]')
    const p = find(range.startContainer)
    if (!p || p !== find(range.endContainer)) {
      select(undefined)
      return
    }
    const before = range.cloneRange()
    before.selectNodeContents(p)
    before.setEnd(range.startContainer, range.startOffset)
    select({
      id: crypto.randomUUID(),
      edition: m.version,
      node: node.id,
      position: window.scrollY,
      locator: locate(),
      created: Date.now(),
      note: '',
      quote,
      anchor: p.dataset.anchor,
      offset: before.toString().length,
      color: 'gold',
    })
  }, [node.id, m.version])
  useEffect(() => {
    if (cover || panel || picture) return
    let pending = 0
    function changed() {
      clearTimeout(pending)
      pending = window.setTimeout(() => {
        if (!window.getSelection()?.isCollapsed) pickText()
        else if (!document.activeElement?.closest('.selection')) select(undefined)
      }, 160)
    }
    document.addEventListener('selectionchange', changed)
    return () => {
      clearTimeout(pending)
      document.removeEventListener('selectionchange', changed)
    }
  }, [pickText, panel, picture, cover])
  function annotate(color: string, note = false) {
    const text = note ? prompt('写下笔记', '') : ''
    if (selection && text !== null) writeMarks([...marks, { ...selection, color, note: text }])
    window.getSelection()?.removeAllRanges()
    select(undefined)
  }
  useEffect(() => {
    if (alert) {
      const timer = setTimeout(() => notify(''), 4200)
      return () => clearTimeout(timer)
    }
  }, [alert])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape' && !panel && !picture) {
        if (selection) select(undefined)
        else if (focus) setFocus(false)
        else if (review) {
          setCover(review.cover)
          setReview(undefined)
        }
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [panel, focus, picture, review, selection])
  useLayoutEffect(() => {
    if (cover) {
      window.scrollTo(0, 0)
      return
    }
    function flush() {
      if (
        !review &&
        !paused &&
        !persist(key + 'auto', save(book, s, position.current, undefined, point.current))
      )
        notify('自动存档失败，请导出一份进度。')
    }
    return followPage(
      review?.position ?? position.current,
      review ? review.locator : point.current,
      (y, locator) => {
        const max = document.documentElement.scrollHeight - window.innerHeight
        if (progress.current)
          progress.current.style.width = Math.min(100, Math.round((max > 0 ? y / max : 1) * 100)) + '%'
        if (!review) {
          position.current = y
          point.current = locator
        }
      },
      flush,
    )
  }, [s, review, cover, key, book, focus, paused])
  const style = {
    '--accent': prefs.theme === 'night' ? '#eda69a' : m.style?.accent,
    '--size': prefs.size + 'px',
    '--leading': prefs.line,
    '--gap': prefs.gap + 'em',
    '--width': prefs.width + 'px',
    '--indent': prefs.indent ? '2em' : '0',
    '--reading':
      prefs.font === '宋体'
        ? 'var(--serif)'
        : prefs.font === '楷体'
          ? 'Kaiti SC, KaiTi, serif'
          : 'var(--sans)',
  } as CSSProperties
  const scope = { book, s, entities, term, inspect, label, zoom }
  const title =
    panel === '书签与笔记' && !has('notes')
      ? '书签'
      : trail.length
        ? '词条'
        : panel === '阅读历程'
          ? (m.style?.journey ?? panel)
          : panel
  return (
    <div data-theme={prefs.theme} style={style} className={'shell ' + (focus ? 'focus' : '')}>
      {cover ? (
        <Cover
          m={m}
          resumed={resumed}
          start={begin}
          open={open}
          explore={() => (mode === 'explore' ? begin() : switchMode('explore'))}
          zoom={zoom}
        />
      ) : (
        <>
          <header className="bar readingBar">
            <nav>
              <button aria-label="目录" title="目录" onClick={() => open('目录')}>
                <List />
              </button>
              <button
                className="navText titleHome"
                title="返回封面"
                onClick={() => {
                  setReview(undefined)
                  setCover(true)
                  setFocus(false)
                }}
              >
                {m.title}
              </button>
            </nav>
            <nav>
              <button title="搜索" aria-label="搜索" onClick={() => open('搜索')}>
                <Search />
              </button>
              <button
                title={bookmark ? '移除书签' : '添加书签'}
                aria-label={bookmark ? '移除书签' : '添加书签'}
                onClick={mark}
              >
                {bookmark ? <BookmarkCheck className="red" /> : <Bookmark />}
              </button>
              {voice && (
                <span className={'voice' + (voice.status === '朗读' ? '' : ' playing')}>
                  <button aria-label={voice.status} title={voice.status} onClick={voice.toggle}>
                    {voice.status === '暂停' ? <Pause /> : <Play />}
                  </button>
                  {voice.status !== '朗读' && (
                    <button aria-label="停止朗读" onClick={voice.stop}>
                      <Square />
                    </button>
                  )}
                </span>
              )}
              <button title="阅读设置" aria-label="阅读设置" onClick={() => open('阅读设置')}>
                <SlidersHorizontal />
              </button>
              <button
                className="wide"
                title="专注阅读"
                aria-label="专注阅读"
                onClick={() => setFocus(true)}
              >
                <Maximize />
              </button>
              {prefs.assist && has('glossary') && (
                <button
                  className="wide"
                  title="章节速览"
                  aria-label="章节速览"
                  onClick={() => open('章节速览')}
                >
                  <PanelRight />
                </button>
              )}
            </nav>
            <div className="progress" ref={progress} />
          </header>
          {focus && (
            <button className="exit" onClick={() => setFocus(false)} aria-label="退出专注">
              <Minimize />
            </button>
          )}
          <main>
            {paused && (
              <button className="backupNotice" onClick={() => open('存档')}>
                自动保存已暂停 · 查看原档
              </button>
            )}
            {review && (
              <button className="review" onClick={exitReview}>
                <ArrowLeft />
                回顾中 · 返回当前进度
              </button>
            )}
            {mode === 'explore' && !review && (
              <button className="review" onClick={() => switchMode('story')}>
                <Compass />
                自由探索 · 返回原书模式
              </button>
            )}
            <div className="paper" onMouseUp={pickText} onKeyUp={pickText}>
              <GameNodeView
                key={node.id + s.history.length}
                {...scope}
                choices={rt.choices(s)}
                tour={!!tour}
                cue={cue}
                sound={sound}
                focus={focus}
                blocked={rt.inspect(s).blocked}
                node={node}
                review={!!review}
                prefs={prefs}
                marks={nodeMarks}
                title={label(node)}
                previous={linear && order > 0 ? () => jump(rt.chapters[order - 1].id) : undefined}
                select={(i) => action(() => rt.choose(s, i))}
                solve={(answer) => action(() => rt.solve(s, answer))}
                back={exitReview}
                open={open}
                restart={restart}
              />
            </div>
            <footer className="folio">
              <button onClick={() => open('阅读历程')}>
                <History />
                {linear
                  ? order + 1 + ' / ' + rt.chapters.length
                  : '已探索 ' +
                    s.visited.filter((id) => !rt.get(id).reference).length +
                    ' / ' +
                    rt.chapters.length}
              </button>
              {!review && has('variables') && prefs.stats && (
                <button onClick={() => open('阅读历程')}>
                  {Object.entries(s.values).map(([k, v]) => (
                    <span key={k}>
                      {book.rules.variables?.[k]?.label} <b>{String(v)}</b>
                    </span>
                  ))}
                </button>
              )}
              <button aria-label="存档" onClick={() => open('存档')}>
                <FolderOpen />
                存档
              </button>
            </footer>
          </main>
        </>
      )}
      {selection && !panel && (
        <div className="selection">
          {has('notes') && (
            <>
              <button title="黄色划线" aria-label="黄色划线" onClick={() => annotate('gold')}>
                <Highlighter />
              </button>
              <button className="dot sage" aria-label="绿色划线" onClick={() => annotate('sage')} />
              <button className="dot rose" aria-label="红色划线" onClick={() => annotate('rose')} />
              <button aria-label="添加笔记" onClick={() => annotate('gold', true)}>
                <NotebookPen />
              </button>
            </>
          )}
          {has('glossary') && (
            <button
              aria-label="查询"
              onClick={() => {
                open('搜索')
                setQuery(selection.quote ?? '')
              }}
            >
              <Search />
            </button>
          )}
          <button
            aria-label="复制"
            onClick={() => {
              if (!navigator.clipboard) notify('请使用系统复制功能')
              else
                navigator.clipboard
                  .writeText(selection.quote ?? '')
                  .then(() => notify('已复制'))
                  .catch(() => notify('未能复制，请使用系统复制功能'))
              select(undefined)
            }}
          >
            <Copy />
          </button>
          <button aria-label="关闭选区" onClick={() => select(undefined)}>
            <X />
          </button>
        </div>
      )}
      {panel && (
        <Drawer
          key={panel}
          title={title ?? ''}
          depth={trail.length}
          compact={trail.length > 0}
          left={panel === '目录' || panel === '书架'}
          close={close}
          back={
            trail.length && (trail.length > 1 || panel !== '词条')
              ? () => setTrail(trail.slice(0, -1))
              : undefined
          }
        >
          {alert && <small role="status">{alert}</small>}
          {trail.length > 0 ||
          ['知识库', '搜索', '章节速览', '关系', '时间轴', '地图', '人物图鉴'].includes(panel) ? (
            <Knowledge
              key={panel}
              {...scope}
              node={node}
              panel={panel}
              detail={trail.at(-1)}
              query={query}
              setQuery={setQuery}
              open={open}
              full={prefs.full || mode === 'explore'}
            />
          ) : panel === '书架' ? (
            <Library
              catalog={catalog}
              current={m.id}
              choose={(id) => {
                if (id === m.id) {
                  close()
                  setCover(true)
                  setReview(undefined)
                } else switchBook(id)
              }}
            />
          ) : panel === '阅读设置' ? (
            <Settings tour={!!tour} theme={m.theme} value={prefs} set={settings} has={has} />
          ) : panel === '存档' ? (
            <Slots
              book={book}
              auto={() => save(book, s, position.current, undefined, point.current)}
              values={slots}
              paused={paused}
              set={writeSlots}
              load={load}
              restart={restart}
              notify={notify}
            />
          ) : panel === '阅读历程' ? (
            <Journey {...scope} readCount={known.length} rewind={(i) => action(() => rt.rewind(s, i))} />
          ) : panel === '书签与笔记' ? (
            <Notes {...scope} marks={marks} update={writeMarks} />
          ) : panel === '图版' ? (
            <Gallery {...scope} full={prefs.full || mode === 'explore'} />
          ) : panel === '关于本书' ? (
            <>
              <h2>{m.title}</h2>
              <p>
                {m.author} 著 {m.translator && ' · ' + m.translator + ' 译'}
              </p>
              <p>{m.copyright}</p>
              {m.extensions?.['diagnostics'] === true && (
                <details>
                  <summary>规则诊断</summary>
                  <p>只记录当前进度、最近一次异常和规则判定。文件可能包含未读章节编号，保存在本机。</p>
                  <button
                    className="link"
                    onClick={() =>
                      download(
                        m.id + '-diagnostic.json',
                        JSON.stringify(
                          {
                            book: m.id,
                            edition: m.version,
                            mode,
                            current: rt.inspect(s),
                            values: s.values,
                            inventory: s.inventory,
                            lastIssue: read(key + 'diagnostic', null),
                          },
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    导出规则诊断
                  </button>
                </details>
              )}
              {m.sources?.map((v) => (
                <p key={v.label}>
                  <a href={v.url} target="_blank" rel="noreferrer">
                    {v.label}
                  </a>
                </p>
              ))}
              <small>
                版本 {m.version} · 作品格式 {m.formatVersion}
              </small>
            </>
          ) : panel === '阅读指南' ? (
            <>
              <h2>{m.title}</h2>
              {tour && (
                <aside>
                  {tour.title} ·
                  演出路线有独立存档。选择带◆的选项可以走到尾声。也可以改走其他分支，重新遇到路线章节时提示会恢复。环境音默认关闭。
                </aside>
              )}
              <p>{m.style?.guide}</p>
              <p>
                {has('notes') && '选中一段内的文字可以划线或写笔记。'}
                目录中可以回顾行程，阅读设置中可以调整字号、主题和辅助提示。
              </p>
              <button className="primary" onClick={close}>
                {cover ? '返回封面' : '进入正文'}
                <ArrowLeft />
              </button>
            </>
          ) : (
            <>
              <button
                className="bookInfo"
                onClick={() => {
                  close()
                  setReview(undefined)
                  setCover(true)
                }}
              >
                {m.cover && <img src={asset(m, m.cover)} alt="封面" />}
                <span>
                  {m.title}
                  <small>{m.author}</small>
                </span>
                <ChevronRight />
              </button>
              <div className="navList">
                <button
                  onClick={() => {
                    close()
                    setReview(undefined)
                    begin()
                  }}
                >
                  <BookOpen />
                  继续阅读
                </button>
                {voice && (
                  <button
                    className="mobileSpeech"
                    onClick={() => {
                      close()
                      voice.toggle()
                    }}
                  >
                    {voice.status === '暂停' ? <Pause /> : <Play />}
                    {voice.status}
                  </button>
                )}
                {prefs.assist && has('glossary') && (
                  <button className="mobileSpeech" onClick={() => open('章节速览')}>
                    <PanelRight />
                    章节速览
                  </button>
                )}
                <button onClick={() => open('阅读历程')}>
                  <History />
                  {m.style?.journey ?? '阅读历程'}
                </button>
                {has('glossary') && (
                  <button onClick={() => open('知识库')}>
                    <NotebookTabs />
                    知识库
                  </button>
                )}
                {has('characters') && (
                  <button onClick={() => open('人物图鉴')}>
                    <BookOpen />
                    人物图鉴
                  </button>
                )}
                {has('timeline') && (
                  <button onClick={() => open('时间轴')}>
                    <Clock3 />
                    时间轴
                  </button>
                )}
                {has('relationships') && (
                  <button onClick={() => open('关系')}>
                    <Network />
                    关系图
                  </button>
                )}
                {has('map') && m.map && (
                  <button onClick={() => open('地图')}>
                    <Map />
                    地图
                  </button>
                )}
                {has('illustrations') && (
                  <button onClick={() => open('图版')}>
                    <Image />
                    插图档案
                  </button>
                )}
                <button onClick={() => open('书签与笔记')}>
                  <BookMarked />
                  {has('notes') ? '书签与笔记' : '书签'}
                </button>
                <button onClick={() => open('存档')}>
                  <FolderOpen />
                  我的存档
                </button>
                <button onClick={() => open('阅读设置')}>
                  <SlidersHorizontal />
                  阅读设置
                </button>
                <button
                  onClick={() => {
                    close()
                    setFocus(true)
                    setCover(false)
                  }}
                >
                  <Maximize />
                  专注阅读
                </button>

                {!tour && has('explore') && (
                  <button onClick={() => switchMode(mode === 'story' ? 'explore' : 'story')}>
                    <Compass />
                    {mode === 'story' ? '自由探索' : '原书模式'}
                  </button>
                )}
                {m.style?.guide && (
                  <button onClick={() => open('阅读指南')}>
                    <CircleHelp />
                    阅读指南
                  </button>
                )}
                <button onClick={() => open('关于本书')}>
                  <Info />
                  关于本书
                </button>
                <button onClick={() => open('书架')}>
                  <LibraryBig />
                  我的书架
                </button>
              </div>
              {m.locales && (
                <div className="row">
                  <button onClick={() => switchLocale('')}>原文</button>
                  {m.locales.map((l) => (
                    <button key={l} onClick={() => switchLocale(l)}>
                      {l}
                    </button>
                  ))}
                </div>
              )}
              <h3>{linear || mode === 'explore' ? '全部章节' : '已读章节 · 仅回顾'}</h3>
              {book.nodes
                .filter((n) =>
                  n.reference
                    ? !book.nodes.some((b) => b.ending?.epilogue === n.id) || s.visited.includes(n.id)
                    : linear || mode === 'explore' || s.visited.includes(n.id),
                )
                .map((n, i, visible) => (
                  <Fragment key={n.id}>
                    {n.chapter && visible[i - 1]?.chapter !== n.chapter && <h3>{n.chapter}</h3>}
                    <button className="listItem" onClick={() => jump(n.id)}>
                      <FileText />
                      {label(n)}
                      <small>{n.date}</small>
                    </button>
                  </Fragment>
                ))}
            </>
          )}
        </Drawer>
      )}
      {picture && <Zoom {...picture} close={() => setPicture(undefined)} />}
      {alert && !panel && (
        <output className="toast" onClick={() => notify('')}>
          {alert}
        </output>
      )}
    </div>
  )
}
