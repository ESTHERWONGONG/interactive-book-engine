import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, X, Minus, Plus } from 'lucide-react'
import type { Feature } from '../format/model'
import { defaults, type Prefs } from './storage'
export function Drawer({
  title,
  children,
  close,
  back,
  left = false,
  compact = false,
  depth = 0,
}: {
  title: string
  children: ReactNode
  close: () => void
  back?: () => void
  left?: boolean
  compact?: boolean
  depth?: number
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  const offsets = useRef<number[]>([])
  useLayoutEffect(() => {
    inside.current?.scrollTo(0, offsets.current[depth] ?? 0)
    offsets.current.length = depth + 1
  }, [depth])
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const vv = window.visualViewport
    const fit = () => {
      const inset = vv && vv.scale === 1 ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
      d.style.setProperty('--keyboard', inset + 'px')
    }
    fit()
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    return () => {
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
      d.close()
    }
  }, [])
  const drag = useRef<number | undefined>(undefined)
  function reset() {
    drag.current = undefined
    ref.current?.style.removeProperty('--pull')
  }
  return (
    <dialog
      ref={ref}
      className={'drawer ' + (left ? 'left' : compact ? 'compact' : '')}
      onCancel={(e) => {
        e.preventDefault()
        if (back) back()
        else close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      aria-label={title}
    >
      <div className="drawerBody">
        <div
          className="drawerHead"
          onTouchStart={(e) => {
            if (
              left ||
              !matchMedia('(max-width: 740px)').matches ||
              e.touches.length !== 1 ||
              (e.target as Element).closest('button')
            )
              return
            drag.current = e.touches[0].clientY
          }}
          onTouchMove={(e) => {
            if (drag.current === undefined) return
            if (e.touches.length !== 1) {
              reset()
              return
            }
            ref.current?.style.setProperty(
              '--pull',
              Math.max(0, e.touches[0].clientY - drag.current) + 'px',
            )
          }}
          onTouchCancel={reset}
          onTouchEnd={(e) => {
            const start = drag.current
            reset()
            if (start !== undefined && e.changedTouches[0].clientY - start > 64) close()
          }}
        >
          {back && (
            <button aria-label="返回" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div
          className="inside"
          ref={inside}
          onScroll={(e) => {
            offsets.current[depth] = e.currentTarget.scrollTop
          }}
        >
          {children}
        </div>
      </div>
    </dialog>
  )
}
export function Zoom({ src, title, close }: { src: string; title: string; close: () => void }) {
  const [size, set] = useState(1)
  const ref = useRef<HTMLDialogElement>(null),
    pinch = useRef(0)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="lightbox" aria-label="查看插图" onCancel={close}>
      <div
        className="viewer"
        onTouchMove={(e) => {
          const [a, b] = Array.from(e.touches)
          if (a && b) {
            const delta = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)
            if (pinch.current) set(Math.min(5, Math.max(1, (size * delta) / pinch.current)))
            pinch.current = delta
          }
        }}
        onTouchEnd={() => (pinch.current = 0)}
      >
        <img alt={title} src={src} style={{ width: size * 100 + '%', height: size * 100 + '%' }} />
      </div>
      <div className="zoomTools">
        <span>{title}</span>
        <button aria-label="缩小" onClick={() => set(Math.max(1, size - 0.5))}>
          <Minus />
        </button>
        <button aria-label="放大" onClick={() => set(Math.min(5, size + 0.5))}>
          <Plus />
        </button>
        <button aria-label="关闭插图" onClick={close}>
          <X />
        </button>
      </div>
    </dialog>
  )
}
export function Settings({
  tour,
  value,
  set,
  has,
  theme,
}: {
  tour?: boolean
  theme: string
  value: Prefs
  set: (v: Prefs) => void
  has: (f: Feature) => boolean
}) {
  function update<K extends keyof Prefs>(k: K, v: Prefs[K]) {
    set({ ...value, [k]: v })
  }
  function range(k: keyof Prefs, title: string, min: number, max: number, step: number) {
    return (
      <label className="range">
        {title}
        <output>{value[k]}</output>
        <input
          aria-label={title}
          type="range"
          min={min}
          max={max}
          step={step}
          value={Number(value[k])}
          onChange={(e) => update(k, Number(e.target.value))}
        />
      </label>
    )
  }
  function toggle(k: keyof Prefs, label: string) {
    return (
      <label className="check">
        {label}
        <input type="checkbox" checked={!!value[k]} onChange={(e) => update(k, e.target.checked)} />
      </label>
    )
  }
  return (
    <>
      {tour && (
        <>
          <h3>演出导读</h3>
          {toggle('motion', '文字演出')}
          {range('music', '环境音量', 0, 100, 5)}
          <small>点击章节标题旁的声音按钮开启环境音。朗读时自动降低音量。</small>
        </>
      )}
      <h3>阅读主题</h3>
      <div className="row themes">
        {Object.entries({ paper: '纸张', white: '纯白', night: '夜间', warm: '护眼' }).map(
          ([id, label]) => (
            <button
              key={id}
              data-theme={id}
              aria-pressed={value.theme === id}
              onClick={() => update('theme', id)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      <div className="row">
        {['宋体', '黑体', '楷体'].map((f) => (
          <button key={f} aria-pressed={value.font === f} onClick={() => update('font', f)}>
            {f}
          </button>
        ))}
      </div>
      {range('size', '字号', 15, 30, 1)}
      {range('line', '行距', 1.4, 2.6, 0.05)}
      {range('gap', '段距', 0.5, 2, 0.05)}
      {range('width', '栏宽', 480, 860, 10)}
      {toggle('indent', '首行缩进')}
      {has('glossary') && (
        <>
          <h3>行内查词</h3>
          <div className="row">
            {['首次', '全部', '关闭'].map((v) => (
              <button key={v} aria-pressed={v === value.terms} onClick={() => update('terms', v)}>
                {v}
              </button>
            ))}
          </div>
          {toggle('assist', '显示阅读辅助')}
          {toggle('full', '完整资料（可能剧透）')}
        </>
      )}
      {has('variables') && toggle('stats', '显示属性')}
      {has('branching') && toggle('numbers', '显示原书跳转编号')}
      {has('narration') && range('rate', '朗读速度', 0.5, 2, 0.1)}
      <button className="outline" onClick={() => set({ ...defaults, theme })}>
        恢复默认排版
      </button>
    </>
  )
}
