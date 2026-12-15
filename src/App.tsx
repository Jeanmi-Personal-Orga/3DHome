import { useEffect, useState } from 'react'
import { Compare } from './Compare'
import { Editor } from './Editor'
import { Home } from './Home'

type Route = { kind: 'home' } | { kind: 'project'; id: string } | { kind: 'compare'; ids: string[] }

/** Adresses : « #/projet/<id> », « #/comparer/<id>,<id>… ». Un rechargement rouvre le même écran. */
const readRoute = (): Route => {
  const p = /^#\/projet\/([a-z0-9-]+)$/.exec(window.location.hash)
  if (p) return { kind: 'project', id: p[1]! }
  const c = /^#\/comparer\/([a-z0-9-]+(?:,[a-z0-9-]+){1,3})$/.exec(window.location.hash)
  if (c) return { kind: 'compare', ids: c[1]!.split(',') }
  return { kind: 'home' }
}

export function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const open = (id: string | null) => {
    window.location.hash = id ? `#/projet/${id}` : ''
  }
  const compare = (ids: string[]) => {
    window.location.hash = `#/comparer/${ids.join(',')}`
  }
  if (route.kind === 'project') return <Editor key={route.id} id={route.id} onBack={() => open(null)} />
  if (route.kind === 'compare') return <Compare key={route.ids.join(',')} ids={route.ids} onBack={() => open(null)} onOpen={open} />
  return <Home onOpen={open} onCompare={compare} />
}
