import { useEffect, useState } from 'react'

export type Route = { page: 'home' } | { page: 'design'; name: string }

function parse(): Route {
  const m = /^\/d\/(.+)$/.exec(location.pathname)
  return m ? { page: 'design', name: decodeURIComponent(m[1]) } : { page: 'home' }
}

export function go(path: string, replace = false) {
  if (replace) history.replaceState(null, '', path)
  else history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export const designPath = (name: string) => `/d/${encodeURIComponent(name)}`

export function useRoute(): Route {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const on = () => setRoute(parse())
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  return route
}
