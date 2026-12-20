import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Compass,
  LibraryBig,
  Search,
  SlidersHorizontal,
  Info,
  NotebookTabs,
  FolderOpen,
} from 'lucide-react'
import type { Manifest } from '../format/model'
import { reading } from '../format/reading'
import { asset, guided, type Panel } from './storage'
export default function Cover({
  m,
  resumed,
  start,
  open,
  explore,
  zoom,
}: {
  m: Manifest
  resumed: boolean
  start: () => void
  open: (p: Panel) => void
  explore: () => void
  zoom: (src: string, title: string) => void
}) {
  const tour = reading(m)?.tour,
    isTour = guided(m)
  const art = m.style?.art ?? m.cover
  const title = m.style?.coverTitle ?? m.title
  const words = title.split('\n')
  return (
    <div className="cover">
      <header className="bar">
        <button className="navText" onClick={() => open('书架')}>
          <LibraryBig />
          我的书架
        </button>
        <span className="barTitle">{isTour ? '演出导读' : m.style?.kicker}</span>
        <nav>
          <button title="搜索" aria-label="搜索" onClick={() => open('搜索')}>
            <Search />
          </button>
          <button
            title={m.features.includes('notes') ? '书签与笔记' : '书签'}
            aria-label={m.features.includes('notes') ? '书签与笔记' : '书签'}
            onClick={() => open('书签与笔记')}
          >
            <BookMarked />
          </button>
          <button title="阅读设置" aria-label="阅读设置" onClick={() => open('阅读设置')}>
            <SlidersHorizontal />
          </button>
        </nav>
      </header>
      <main className={'front ' + (!art ? 'noArt' : '')}>
        <div className="titleBlock">
          <div className="eyebrow">
            <i />
            {isTour ? '演出导读 · ' + tour?.title : (m.subtitle ?? m.language)}
          </div>
          <h1>
            {words.map((line) => (
              <span key={line}>
                {line
                  .split(/(\d+)/)
                  .map((word, i) => (/^\d+$/.test(word) ? <em key={i}>{word}</em> : word))}
              </span>
            ))}
          </h1>
          <div className="byline">
            <span>{m.author} 著</span>
            {m.translator && <span>{m.translator} 译</span>}
          </div>
          <p>{m.description}</p>
          <div className="cta">
            <button className="primary" onClick={start}>
              <BookOpen />
              {resumed ? '继续阅读' : '开始阅读'}
              <ArrowRight />
            </button>
            {!isTour && m.features.includes('explore') && (
              <button className="plain" onClick={explore}>
                <Compass />
                自由探索
              </button>
            )}
          </div>
          {tour && (
            <div className="tourLink">
              <a href={'?book=' + encodeURIComponent(m.id) + (isTour ? '' : '&tour=1')}>
                {isTour ? '返回普通阅读' : '演出导读 · ' + tour.title}
                <ArrowRight size={15} />
              </a>
              <small>
                {isTour
                  ? tour.acts.length + ' 幕 · 跟随 ◆ 选择，环境音默认关闭'
                  : '导读拥有独立进度，保留普通阅读存档。'}
              </small>
            </div>
          )}
        </div>
        {art && (
          <figure className="frontArt">
            <button
              onClick={() => zoom(asset(m, art), m.style?.caption ?? m.title)}
              aria-label="放大封面插图"
            >
              <img alt={m.style?.caption ?? m.title} src={asset(m, art)} />
            </button>
            {m.style?.caption && <figcaption>{m.style.caption}</figcaption>}
          </figure>
        )}
      </main>
      <footer className="coverFoot">
        <button onClick={() => open(m.style?.guide ? '阅读指南' : '目录')}>
          <BookOpen />
          {m.style?.guide ? '阅读指南' : '章节目录'}
        </button>
        {m.features.includes('glossary') && (
          <button onClick={() => open('知识库')}>
            <NotebookTabs />
            知识库
          </button>
        )}
        <button onClick={() => open('存档')}>
          <FolderOpen />
          我的存档
        </button>
        <button onClick={() => open('关于本书')}>
          <Info />
          关于本书
        </button>
      </footer>
    </div>
  )
}
