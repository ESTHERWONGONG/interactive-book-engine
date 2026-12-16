import Markdown from 'react-markdown'
import type { Element, ElementContent, Root } from 'hast'
import { useMemo } from 'react'
import { buildIndex } from '../knowledge'
import type { Entity, Manifest } from '../format/model'
import { asset, type Mark } from './storage'

function blockID(value: string) {
  let result = 5381
  for (const c of value) result = Math.imul(result, 33) ^ c.charCodeAt(0)
  return 'p' + (result >>> 0).toString(36)
}
const plain = (n: ElementContent): string =>
  n.type === 'text' ? n.value : n.type === 'element' ? n.children.map(plain).join('') : ''
function wrap(tagName: string, properties: Element['properties'], children: ElementContent[]): Element {
  return { type: 'element', tagName, properties, children }
}

function annotate(index: ReturnType<typeof buildIndex>, mode: string, marks: Mark[]) {
  return () => (tree: Root) => {
    const marked = new Set<string>(),
      counts = new Map<string, number>()
    const blocks: string[] = []
    function gather(n: Root | Element) {
      for (const child of n.children)
        if (child.type === 'element') {
          if (
            child.tagName === 'p' ||
            (child.tagName === 'li' &&
              !child.children.some((c) => c.type === 'element' && c.tagName === 'p'))
          )
            blocks.push(plain(child))
          else gather(child)
        }
    }
    gather(tree)
    function handle(block: Element) {
      const text = plain(block)
      const hash = blockID(text),
        ordinal = counts.get(hash) ?? 0
      counts.set(hash, ordinal + 1)
      const anchor = hash + '-' + ordinal
      block.properties['data-anchor'] = anchor
      const ranges = marks.flatMap((mark) => {
        if (!mark.quote || !text.includes(mark.quote)) return []
        if (
          mark.anchor !== anchor &&
          (blocks.some((b) => blockID(b) === mark.anchor?.split('-')[0]) ||
            blocks.filter((b) => b.includes(mark.quote!)).length !== 1)
        )
          return []
        const at = mark.offset ?? 0
        const start = text.startsWith(mark.quote, at) ? at : text.indexOf(mark.quote)
        return [{ start, end: start + mark.quote.length, mark }]
      })
      let offset = 0
      function visit(parent: Element) {
        parent.children = parent.children.flatMap((child): ElementContent[] => {
          if (child.type === 'element') {
            if (['a', 'code', 'button'].includes(child.tagName)) offset += plain(child).length
            else visit(child)
            return [child]
          }
          if (child.type !== 'text') return [child]
          const value = child.value
          const hits =
            mode === '关闭'
              ? []
              : index.find(value).filter((hit) => {
                  if (mode === '首次' && marked.has(hit.entity.id)) return false
                  marked.add(hit.entity.id)
                  return true
                })
          const points = new Set([0, value.length])
          for (const h of hits) {
            points.add(h.start)
            points.add(h.end)
          }
          for (const r of ranges)
            for (const edge of [r.start, r.end])
              if (edge > offset && edge < offset + value.length) points.add(edge - offset)
          const parts = [...points].sort((a, b) => a - b)
          const items: ElementContent[] = []
          for (let i = 1; i < parts.length; i++) {
            const at = parts[i - 1]
            const term = hits.find((h) => at >= h.start && at < h.end)?.entity
            const m = ranges.find((r) => at + offset >= r.start && at + offset < r.end)?.mark
            let item: ElementContent = { type: 'text', value: value.slice(at, parts[i]) }
            if (m)
              item = wrap('mark', { className: ['mark-' + m.color], title: m.note, 'data-note': m.id }, [
                item,
              ])
            if (term)
              item = wrap(
                'button',
                {
                  type: 'button',
                  className: ['term'],
                  'data-term': term.id,
                  'data-hint': term.description.slice(0, 85),
                },
                [item],
              )
            items.push(item)
          }
          offset += value.length
          return items
        })
      }
      visit(block)
    }
    function walk(n: Root | Element) {
      for (const child of n.children)
        if (child.type === 'element') {
          if (
            child.tagName === 'p' ||
            (child.tagName === 'li' &&
              !child.children.some((c) => c.type === 'element' && c.tagName === 'p'))
          )
            handle(child)
          else walk(child)
        }
    }
    walk(tree)
  }
}
export default function Prose({
  text,
  entities,
  mode,
  marks,
  open,
  manifest,
  zoom,
}: {
  text: string
  entities: Entity[]
  mode: string
  marks: Mark[]
  open: (id: string) => void
  manifest: Manifest
  zoom: (url: string, title: string) => void
}) {
  const index = useMemo(() => buildIndex(entities), [entities])
  return (
    <div
      className="prose"
      onClick={(e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>('[data-term]')
        if (t?.dataset.term && !window.getSelection()?.toString()) open(t.dataset.term)
      }}
    >
      <Markdown
        skipHtml
        rehypePlugins={[annotate(index, mode, marks)]}
        components={{
          img: ({ src, alt }) =>
            typeof src === 'string' && /^assets\/(?!.*\.\.)/.test(src) ? (
              <button className="plate" onClick={() => zoom(asset(manifest, src), alt ?? '插图')}>
                <img src={asset(manifest, src)} loading="lazy" alt={alt ?? '插图'} />
              </button>
            ) : null,
          a: ({ href, children }) =>
            href && /^https?:/.test(href) ? (
              <a href={href} rel="noreferrer" target="_blank">
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
