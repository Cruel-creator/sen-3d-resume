import { Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

// Each page loads its own chunk, so the game never downloads the résumé's 3D scene and vice versa.
const App = lazy(() => import('./App'))
const Monaco = lazy(() => import('./monaco/Monaco'))

// "#resume" shows the scroll résumé (Quick view); anything else (including the old "#monaco") is Chirag GP.
type Route = 'resume' | 'game'
const routeOf = (h: string): Route => (h === '#resume' ? 'resume' : 'game')

function useRoute() {
  const [route, setRoute] = useState(() => routeOf(window.location.hash))
  useEffect(() => {
    const onHash = () => {
      setRoute(routeOf(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return route
}

function Root() {
  const route = useRoute()
  useEffect(() => {
    if (route === 'resume') document.title = 'Chirag Golechha — Operator & AI Builder'
  }, [route])
  return <Suspense fallback={null}>{route === 'resume' ? <App /> : <Monaco />}</Suspense>
}

createRoot(document.getElementById('root')!).render(<Root />)
