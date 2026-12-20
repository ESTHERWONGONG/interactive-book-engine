import type { cueFor } from '../format/reading'
import type { useAmbience } from '../reader/useAmbience'
import { Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { ArrowRight, ArrowLeft, RotateCcw, BookOpen, ArrowUpRight } from 'lucide-react'
import type { Book, Choice, Entity, StoryNode } from '../format/model'
import { type Session, matches } from '../core/engine'
import Prose from '../reader/Prose'
import { asset, type Mark, type Prefs, type Panel } from '../reader/storage'
export default function GameNodeView({
  book,
  node,
  s,
  choices,
  cue,
  sound,
  tour,
  focus,
  blocked,
  review,
  prefs,
  entities,
  marks,
  term,
  zoom,
  select,
  solve,
  back,
  restart,
  open,
  previous,
  title,
}: {
  book: Book
  node: StoryNode
  s: Session
  choices: Choice[]
  cue: ReturnType<typeof cueFor>
  sound: ReturnType<typeof useAmbience>
  tour: boolean
  focus: boolean
  blocked: boolean
  review: boolean
  prefs: Prefs
  entities: Entity[]
  marks: Mark[]
  term: (id: string) => void
  zoom: (url: string, title: string) => void
  select: (i: number) => void
  solve: (answer: string) => void
  back: () => void
  restart: () => void
  open: (p: Panel) => void
  previous?: () => void
  title: string
}) {
  const [answer, setAnswer] = useState('')
  const m = book.manifest,
    has = (f: (typeof m.features)[number]) => m.features.includes(f)
  const events = s.history.at(-1)?.changes ?? []
  const date = [node.date, node.alternateDate].filter(Boolean).join(' · ')
  const puzzle = node.puzzle
  return (
    <article
      aria-label={title}
      className={'page' + (cue && prefs.motion && !focus ? ' staged' : '')}
      data-scene={cue?.index}
      data-pace={cue?.act.pace}
    >
      {tour && !review && !focus && (
        <div className="sceneLine">
          {cue ? (
            <span>
              <b>{String(cue.index + 1).padStart(2, '0')}</b>
              {cue.act.title}{' '}
              <small>
                {cue.position + 1} / {cue.total}
              </small>
            </span>
          ) : (
            <small>已离开导读路线，按原书继续。</small>
          )}
          {cue?.act.sound && (
            <button
              type="button"
              onClick={sound.toggle}
              aria-pressed={sound.enabled}
              data-ready={sound.ready}
              aria-label={sound.enabled ? '关闭环境音' : '开启环境音'}
            >
              {sound.enabled ? <Volume2 /> : <VolumeX />}
              {sound.error
                ? '声音暂不可用'
                : sound.enabled
                  ? prefs.music
                    ? '环境音已开'
                    : '音量为零'
                  : '开启环境音'}
            </button>
          )}
        </div>
      )}
      <div className="chapHead">
        {date &&
          prefs.assist &&
          (has('timeline') ? (
            <button onClick={() => open('时间轴')}>
              {date}
              <ArrowUpRight size={14} />
            </button>
          ) : (
            <small>{date}</small>
          ))}
        <h1>{title}</h1>
        <div className="orn">
          <span>◆</span>
        </div>
      </div>
      <Prose
        text={node.body}
        entities={entities}
        mode={prefs.terms}
        marks={marks}
        open={term}
        manifest={m}
        zoom={zoom}
      />
      {prefs.assist && !focus && entities.length > 0 && (
        <nav className="contextNav" aria-label="阅读资料">
          {has('glossary') && <button onClick={() => open('章节速览')}>本节词条</button>}
          {has('characters') && <button onClick={() => open('人物图鉴')}>人物图鉴</button>}
          {has('timeline') && <button onClick={() => open('时间轴')}>时间轴</button>}
          {has('relationships') && <button onClick={() => open('关系')}>关系图</button>}
        </nav>
      )}
      {node.annotations?.map((note) => (
        <aside key={note}>{note}</aside>
      ))}
      {node.images?.map((img) => (
        <figure key={img.src}>
          <button className="plate" onClick={() => zoom(asset(m, img.src), img.caption)}>
            <img src={asset(m, img.src)} loading="lazy" alt={img.caption} />
          </button>
          <figcaption>{img.caption}</figcaption>
        </figure>
      ))}
      {node.audio && has('audio') && <audio src={asset(m, node.audio)} controls preload="none" />}
      {node.video && <video src={asset(m, node.video)} controls preload="none" />}
      {node.pending && (
        <aside role="note" aria-label="原稿说明">
          {node.pending}
          {!review && <button onClick={() => open('存档')}>打开存档</button>}
        </aside>
      )}
      {blocked && !review && (
        <aside role="alert">
          当前没有满足条件的选项。可保存本节进度，或恢复先前的存档。
          <small>{node.source ?? node.id}</small>
          <button onClick={() => open('存档')}>打开存档</button>
        </aside>
      )}
      {review ? (
        <button className="primary" onClick={back}>
          <ArrowLeft />
          返回当前进度
        </button>
      ) : (
        <>
          {prefs.stats && events.length > 0 && (
            <div className="balance">
              {events.map(({ key, after, before }, i) => (
                <span key={i}>
                  {book.rules.variables?.[key]?.label ?? book.rules.items?.[key]?.label}{' '}
                  {typeof after === 'number'
                    ? (after > Number(before) ? '+' : '') + String(after - Number(before))
                    : typeof after === 'boolean' && book.rules.items?.[key]
                      ? after
                        ? '已获得'
                        : '已失去'
                      : String(after)}
                </span>
              ))}
            </div>
          )}
          {s.ending && (
            <section className="outcome">
              <small>本次路线结束</small>
              <h2>{s.ending.title}</h2>
              <p>
                读过 {s.visited.filter((id) => !book.nodes.find((n) => n.id === id)?.reference).length}{' '}
                节 · 作出 {s.history.filter((h) => h.choice).length} 次选择
              </p>
              <p>
                {Object.entries(s.values)
                  .map(([k, v]) => book.rules.variables?.[k]?.label + ' ' + v)
                  .join('　')}
              </p>
              <button className="link" onClick={() => open('阅读历程')}>
                查看完整历程 <ArrowRight />
              </button>
            </section>
          )}
          <section className="actions" aria-label="阅读指引">
            {choices.length > 1 && <h3>你的选择</h3>}
            {previous && (
              <button onClick={previous}>
                <ArrowLeft />
                上一章
              </button>
            )}
            {choices.map((c, i) => (
              <button key={i} data-guided={cue?.next === c.to || undefined} onClick={() => select(i)}>
                {cue?.next === c.to && choices.length > 1 && (
                  <b className="guideMark" aria-label="导读建议">
                    ◆
                  </b>
                )}
                <span>{c.text}</span>
                {prefs.numbers && <small>{c.to}</small>}
                <ArrowRight />
              </button>
            ))}
            {puzzle && !s.ending && matches(puzzle.when, s) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  solve(answer)
                }}
              >
                <label>
                  {puzzle.prompt}
                  <input
                    required
                    aria-label="谜题答案"
                    inputMode={/^\d+$/.test(puzzle.answer) ? 'numeric' : 'text'}
                    enterKeyHint="go"
                    autoComplete="off"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                  />
                </label>
                <button className="primary" type="submit">
                  提交答案
                </button>
              </form>
            )}
            {s.ending && (
              <button onClick={restart}>
                <RotateCcw />
                重新开始
              </button>
            )}
            {!has('branching') && !choices.length && (
              <button onClick={() => open('目录')}>
                <BookOpen />
                已读至书末 · 查看目录
              </button>
            )}
            {node.pending && <button onClick={() => open('阅读历程')}>回顾历程</button>}
          </section>
        </>
      )}
    </article>
  )
}
