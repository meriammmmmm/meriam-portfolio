export type Theme = 'light' | 'dark'
export const sections = ['top', 'about', 'work', 'skills', 'contact'] as const
export type Section = (typeof sections)[number]
export type Glow = [string, string]

/** The interface is neutral. All colour comes from the light behind the screens. */
export const base: Record<Theme, { bg: string; fg: string; panel: string }> = {
  dark: { bg: '#0b0c0f', fg: '#f4f4f2', panel: '#16181d' },
  light: { bg: '#f1f2f4', fg: '#101114', panel: '#ffffff' },
}

/** Light for each section. In the projects section it follows the project on show instead. */
export const sectionGlow: Record<Section, Glow> = {
  top: ['#8f8aff', '#4f46e5'],
  about: ['#ffb15c', '#ff5a3c'],
  work: ['#ff8a4c', '#ff2f62'],
  skills: ['#5cc8ff', '#2b62ff'],
  contact: ['#ff9a55', '#ff3b5f'],
}

export const paint = (t: Theme, [g1, g2]: Glow) => {
  const s = document.documentElement.style, { bg, fg, panel } = base[t]
  Object.entries({ bg, fg, panel, g1, g2 }).forEach(([k, v]) => s.setProperty('--' + k, v))
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
}
