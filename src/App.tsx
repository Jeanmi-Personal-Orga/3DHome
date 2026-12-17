import { useEffect, useState } from 'react'
import { Compare } from './Compare'
import { Editor } from './Editor'
import { Home } from './Home'
import { readReceived, RECEIVE_PREFIX } from './core/pageCapture'
import { keepReceived, lastProject } from './panels/received'

type Route = { kind: 'home' } | { kind: 'project'; id: string } | { kind: 'compare'; ids: string[] }

/** Adresses : « #/projet/<id> », « #/comparer/<id>,<id>… ». Un rechargement rouvre le même écran. */
const readRoute = (): Route => {
  // Produit envoyé par le bouton « → Mon Plan 3D » : gardé, puis l'adresse est remplacée (le contenu de la page
  // ne reste ni dans l'historique ni dans la barre d'adresse) ; on rouvre le dernier projet, sinon l'accueil.
  if (window.location.hash.startsWith(RECEIVE_PREFIX)) {
    const page = readReceived(window.location.hash)
    if (page) keepReceived(page)
    const id = page ? lastProject() : null
    window.history.replaceState(null, '', id ? `#/projet/${id}` : window.location.pathname + window.location.search)
  }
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
