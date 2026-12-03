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
      const next = routeOf(window.location.hash)
      // Switching between the game and the résumé swaps one whole 3D scene for another. Reload instead
      // of re-rendering, so the old WebGL context, geometry and textures are freed for certain (phones
      // run out of graphics memory otherwise); the files come straight from the browser cache.
      if (next !== route) {
        window.location.reload()
        return
      }
      setRoute(next)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [route])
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
