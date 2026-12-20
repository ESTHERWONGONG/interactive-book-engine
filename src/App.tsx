import { useEffect, useState } from 'react'
import { loadBook } from './format/validate'
import { manifestSchema, type Book, type Manifest } from './format/model'
import { base, read, persist, tab } from './reader/storage'
import Reader from './reader/Reader'

async function fetchData(file: string) {
  const response = await fetch(base + 'library/' + file + '.json')
  if (!response.ok) throw Error('无法读取作品包')
  return response.json()
}
export default function App() {
  const [catalog, setCatalog] = useState<Manifest[]>([])
  const [book, setBook] = useState<Book>()
  const [error, setError] = useState('')

  const [reading, setReading] = useState(false)
  const [chosen, setChosen] = useState(
    () => new URLSearchParams(location.search).get('book') || read<string>('ibe:last', ''),
  )
  const [mode, setMode] = useState<'story' | 'explore'>(() =>
    new URLSearchParams(location.search).get('tour') !== '1' && tab('ibe:mode:' + chosen) === 'explore'
      ? 'explore'
      : 'story',
  )
  const [locale, setLocale] = useState(() => tab('ibe:lang:' + chosen) ?? '')
  useEffect(() => {
    let active = true
    async function load() {
      const list = manifestSchema
        .array()
        .min(1)
        .parse(await fetchData('catalog'))
      const item = list.find((m) => m.id === chosen) ?? list[0]
      const language = locale && item.locales?.includes(locale) ? '.' + locale : ''
      const next = loadBook(await fetchData(item.id + language))
      if (active) {
        document.title = next.manifest.title
        document.documentElement.lang = next.manifest.language
        tab('ibe:lang:' + item.id, language ? locale : '')
        persist('ibe:last', item.id)
        if (!item.features.includes('explore')) setMode('story')
        setCatalog(list)
        setBook(next)
      }
    }
    load().catch((e) => {
      console.error(e)
      if (active) setError('作品未能载入。请检查本地数据或离线缓存。')
    })
    return () => {
      active = false
    }
  }, [chosen, locale])
  if (error)
    return (
      <main className="startup">
        {error}
        <button
          onClick={() => {
            localStorage.removeItem('ibe:last')
            location.assign(location.pathname)
          }}
        >
          返回默认作品
        </button>
      </main>
    )
  if (!book)
    return (
      <main className="startup" aria-busy="true">
        正在打开书页…
      </main>
    )
  return (
    <Reader
      key={book.manifest.id + mode + book.manifest.language}
      book={book}
      catalog={catalog}
      mode={mode}
      startReading={reading}
      switchBook={(id) => {
        setReading(false)
        setLocale(tab('ibe:lang:' + id) ?? '')
        setChosen(id)
        setMode('story')
        history.replaceState(null, '', '?book=' + id)
      }}
      switchMode={(next) => {
        setReading(true)
        setMode(next)
      }}
      switchLocale={(language) => {
        setReading(false)
        setLocale(language)
      }}
    />
  )
}
