import { useEffect, useRef, useState } from 'react'
import { links, portrait, type Dict } from './content'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The opening screen. The 3D scene itself is in hero3d.ts and is drawn on the page's canvas, in the space
 * that `.art` keeps free. The markup inside `.art` is what shows while it loads, or when there is no WebGL.
 */

/** Types each role, holds it, deletes it and moves on to the next. Starts with the last role already written. */
function Typed({ roles }: { roles: string[] }) {
  const [at, setAt] = useState({ role: roles.length - 1, length: 99, back: false })
  const word = roles[at.role], shown = word.slice(0, at.length)
  useEffect(() => {
    if (calm) return
    const full = !at.back && at.length >= word.length, empty = at.back && at.length === 0
    const id = setTimeout(() => setAt(
      full ? { ...at, length: word.length, back: true }
      : empty ? { role: (at.role + 1) % roles.length, length: 1, back: false }
      : { ...at, length: at.length + (at.back ? -1 : 1) }), full ? 2200 : empty ? 350 : at.back ? 32 : 70)
    return () => clearTimeout(id)
  }, [at, word, roles.length])
  return (
    <p className="role">
      <span className="sr">{roles.join(', ')}</span>
      <span aria-hidden="true">{shown}<i /></span>
    </p>
  )
}

const icons = [
  ['GitHub', links.github, <path key="g" d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 2.9.9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.900V21c0 .3.2.6.7.5A10 10 0 0 0 12 2Z" />],
  ['LinkedIn', links.linkedin, <path key="l" d="M6.9 8.800H3.600V20h3.300V8.800ZM5.3 3.500a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.800ZM20.4 13.600c0-3.3-1.8-5-4.2-5-1.9 0-2.8 1-3.3 1.800V8.800H9.700V20H13v-5.600c0-1.5.7-2.7 2.1-2.700s2 1 2 2.700V20h3.300v-6.400Z" />],
  ['Email', links.compose, <path key="m" fillRule="evenodd" d="M4.5 4.500h15A2.5 2.5 0 0 1 22 7v10a2.5 2.5 0 0 1-2.5 2.500h-15A2.5 2.5 0 0 1 2 17V7a2.5 2.5 0 0 1 2.5-2.500Zm.2 1.800L12 12l7.3-5.700H4.700ZM20.2 7.9 12 14.3 3.8 7.900V17c0 .4.3.7.7.7h15c.4 0 .7-.3.7-.7V7.900Z" />],
] as const

export default function Hero({ t }: { t: Dict['ui'] }) {
  const scene = useRef<HTMLDivElement>(null)

  // the whole scene leans towards the pointer; each layer sits at its own depth, so they slide past each other
  useEffect(() => {
    if (calm) return
    const lean = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || scrollY > innerHeight) return
      const s = scene.current!.style
      s.setProperty('--ry', `${(e.clientX / innerWidth - 0.5) * 26}deg`)
      s.setProperty('--rx', `${(0.5 - e.clientY / innerHeight) * 20}deg`)
    }
    addEventListener('pointermove', lean, { passive: true })
    return () => removeEventListener('pointermove', lean)
  }, [])

  const hello = t.home.title.replace(t.brand.name, '').trim()
  return (
    <section id="top">
      <div className="head">
        <h1><span>{hello}</span> {t.brand.name}</h1>
        <Typed key={t.home.role2} roles={[t.home.role1, t.home.role2]} />
      </div>

      <div className="art" id="art">
        <div className="scene" ref={scene}>
          <svg className="ring outer" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49.7" /></svg>
          <svg className="ring inner" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49.6" /></svg>
          <div className="disc"><img src={portrait} alt={t.home.photoAlt} width="900" height="900" /></div>
          <span className="chip tag" aria-hidden="true">&lt;/&gt;</span>
          <span className="chip braces" aria-hidden="true">{'{ }'}</span>
          <p className="pill">{t.home.available}</p>
          <div className="code" dir="ltr" aria-hidden="true">
            <div className="tabbar"><i /><i /><i />{t.brand.codeFile}</div>
            <pre><b>const</b>{' dev = {\n  name: '}<em>"Meriam Mhadhbi"</em>{',\n  stack: '}<em>"React / Next.js"</em>{',\n  status: '}<em>"Open to work"</em>{'\n}'}</pre>
          </div>
        </div>
      </div>

      <div className="rest">
        <p className="lead">{t.home.blurb}</p>
        <div className="row">
          <a className="btn" href="#work">{t.home.viewWork}</a>
          <a className="btn line" href={links.cv} target="_blank" rel="noreferrer">{t.home.downloadCV}</a>
        </div>
        <div className="row">
          {icons.map(([name, href, path]) => (
            <a key={name} className="social" href={href} target="_blank" rel="noreferrer" aria-label={name}><svg viewBox="0 0 24 24" aria-hidden="true">{path}</svg></a>))}
        </div>
      </div>
    </section>
  )
}
