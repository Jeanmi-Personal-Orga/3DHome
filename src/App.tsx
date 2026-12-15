import { useEffect, useState } from 'react'
import { Editor } from './Editor'
import { Home } from './Home'

/** Adresse : « #/projet/<id> ». Un rechargement rouvre le même projet. */
const readRoute = () => {
  const m = /^#\/projet\/([a-z0-9-]+)$/.exec(window.location.hash)
  return m ? m[1]! : null
}

export function App() {
  const [projectId, setProjectId] = useState<string | null>(readRoute)
  useEffect(() => {
    const onHash = () => setProjectId(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (id: string | null) => {
    window.location.hash = id ? `#/projet/${id}` : ''
  }
  return projectId ? <Editor key={projectId} id={projectId} onBack={() => go(null)} /> : <Home onOpen={go} />
}
