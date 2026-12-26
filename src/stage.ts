/**
 * The 3D stage: twelve project screens on a single fixed canvas.
 * The screens never leave. Each section only gives them a new formation:
 *   0 tucked away behind the portrait, 1 exploded stack, 2 spiral, 3 wall, 4 wreath.
 * Scrolling moves `pose` from 0 to 4 and every screen blends between two formations.
 */
import {
  LinearSRGBColorSpace, CanvasTexture, Color, ColorManagement, Euler, ExtrudeGeometry,
  Group, MathUtils, Mesh, PerspectiveCamera, Quaternion,
  Raycaster, Scene, ShaderMaterial, Shape, ShapeGeometry, Texture, TextureLoader, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { Hero3D } from './hero3d'
import { sections } from './theme'

export type Card = { title: string; img: string; glow: [string, string] }
export type StageState = { bg: string; fg: string; panel: string; rtl: boolean; lit: number[] | null; open: number; peek: number; light: boolean; pill: string }
type Hooks = { onReady(): void; onHover(i: number, x: number, y: number): void; onPick(i: number): void }

ColorManagement.enabled = false // screenshots go to the screen untouched

const W = 3.2, BAR = 0.13, H = (W * 539) / 1024 + BAR, DEPTH = 0.09
const { clamp, damp, lerp, smoothstep } = MathUtils
const NARROW = 900

const roundRect = (w: number, h: number, r: number) => {
  const s = new Shape(), x = -w / 2, y = -h / 2
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y)
  return s
}
const face = (shape: Shape) => {
  const g = new ShapeGeometry(shape, 6), p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5)
  return g
}

const vert = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying float vZ;
  void main() {
    vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`
// kind: 0 = screen with its browser bar, 1 = back with the project name, 2 = edge
const frag = /* glsl */ `
  uniform sampler2D map; uniform float ready, dim; uniform int kind; uniform vec3 tint, bg, fg, panel;
  varying vec2 vUv; varying vec3 vN; varying float vZ;
  void main() {
    vec3 c = tint;
    float light = dot(normalize(vN), normalize(vec3(-0.35, 0.65, 0.7)));
    if (kind == 0) {
      float edge = 1.0 - ${(BAR / H).toFixed(4)};
      if (vUv.y > edge) {
        vec2 p = vec2(vUv.x * ${W.toFixed(2)}, (vUv.y - edge) * ${H.toFixed(3)} - ${(BAR / 2).toFixed(3)});
        c = panel;
        for (int i = 0; i < 3; i++) {
          float d = length(p - vec2(0.12 + 0.1 * float(i), 0.0)), a = fwidth(d);
          c = mix(c, mix(panel, fg, 0.35), 1.0 - smoothstep(0.026 - a, 0.026 + a, d));
        }
      } else c = mix(panel, texture2D(map, vec2(vUv.x, vUv.y / edge)).rgb, ready);
      vec2 q = min(vUv, 1.0 - vUv) * vec2(${W.toFixed(2)}, ${H.toFixed(3)});
      c = mix(mix(panel, fg, 0.22), c, smoothstep(0.008, 0.014, min(q.x, q.y)));
      c *= mix(0.72, 1.0, smoothstep(-0.2, 0.75, light));
      // a band of reflected light that slides across the glass as the screen turns
      float band = vUv.x + vUv.y * 0.45 - 0.72 + normalize(vN).x * 1.9;
      c += vec3(0.13) * smoothstep(0.24, 0.0, abs(band)) * smoothstep(0.05, 0.4, abs(normalize(vN).x));
    } else if (kind == 1) {
      c = mix(mix(panel, tint, 0.16), fg, ready * texture2D(map, vUv).r * 0.9);
      vec2 q = min(vUv, 1.0 - vUv) * vec2(${W.toFixed(2)}, ${H.toFixed(3)});
      c = mix(mix(panel, fg, 0.3), c, smoothstep(0.008, 0.014, min(q.x, q.y)));
    } else c = mix(panel, tint, 0.55) * mix(0.8, 1.35, smoothstep(-0.8, 0.9, light));
    float far = smoothstep(14.5, 24.0, vZ) * 0.6;
    gl_FragColor = vec4(mix(c, bg, max(far, dim)), 1.0);
  }`

/** Project name for the back of a screen: white on black, used as a mask. */
const nameplate = (title: string) => {
  const c = document.createElement('canvas'); c.width = 640; c.height = Math.round((640 * H) / W)
  const x = c.getContext('2d')!
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center'
  const words = title.split(' '), size = Math.min(104, 860 / Math.max(...words.map(w => w.length)))
  x.font = `600 ${size}px "Host Grotesk Variable", sans-serif`
  words.forEach((w, i) => x.fillText(w, c.width / 2, c.height / 2 + (i - (words.length - 1) / 2) * size * 1.05, 560))
  return new CanvasTexture(c)
}

type Pose = { p: Vector3; q: Quaternion; s: number; dim: number }
const pose = (): Pose => ({ p: new Vector3(), q: new Quaternion(), s: 1, dim: 0 })
const E = new Euler(), Q = new Quaternion(), V = new Vector3(), Z = new Vector3(0, 0, 1)

export class Stage {
  private gl: WebGLRenderer
  private scene = new Scene()
  private cam = new PerspectiveCamera(35, 1, 0.1, 60)
  private root = new Group()
  private hero: Hero3D
  private art = { x: 0, y: 0, unit: 1 } // where the page leaves room for the opening scene
  private sky = document.getElementById('sky'); private skyAt = 0; private skyGap = 0; private skyY = 0
  private spin = 0; private spinV = 0; private told = false
  private items: { g: Group; front: Mesh; mats: ShaderMaterial[]; lit: number; hover: number; peek: number }[] = []
  private bg = new Color(); private bgTo = new Color()
  private fg = new Color(); private fgTo = new Color(); private panel = new Color(); private panelTo = new Color()
  private state: StageState = { bg: '#0b0c0f', fg: '#f4f4f2', panel: '#16181d', rtl: false, lit: null, open: -1, peek: -1, light: false, pill: '' }
  private tops: number[] = [0, 0, 0, 0, 0]; private heights: number[] = [1, 1, 1, 1, 1]
  private view = { w: 1, h: 1, vw: 1, vh: 1, narrow: false }
  private scroll = 0; private y = -1; private t = 0
  private focus = 0; private last = -1; private raf = 0; private then = 0
  private mouse = new Vector2(); private tilt = new Vector2(); private hovered = -1; private press: { x: number; y: number; at: number; spin: boolean } | null = null
  private ray = new Raycaster(); private off = new AbortController(); private ro: ResizeObserver
  private A = pose(); private B = pose(); private F = pose()

  constructor(canvas: HTMLCanvasElement, private cards: Card[], portraitUrl: string, private calm: boolean, private hooks: Hooks) {
    this.gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = LinearSRGBColorSpace
    this.cam.position.z = 14
    this.scene.add(this.root)

    const shape = roundRect(W, H, 0.17), front = face(shape)
    const edge = new ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -DEPTH)
    cards.forEach(c => {
      const mk = (kind: number) => new ShaderMaterial({
        vertexShader: vert, fragmentShader: frag,
        uniforms: { map: { value: null }, ready: { value: 0 }, dim: { value: 0 }, kind: { value: kind }, tint: { value: new Color(c.glow[0]) }, bg: { value: this.bg }, fg: { value: this.fg }, panel: { value: this.panel } },
      })
      const mats = [mk(0), mk(1), mk(2)], g = new Group()
      const f = new Mesh(front, mats[0]); f.position.z = 0.002
      const b = new Mesh(front, mats[1]); b.rotation.y = Math.PI; b.position.z = -DEPTH - 0.002
      mats[1].uniforms.map.value = null
      g.add(f, b, new Mesh(edge, mats[2])); this.root.add(g)
      this.items.push({ g, front: f, mats, lit: 0, hover: 0, peek: 0 })
    })

    this.hero = new Hero3D(this.gl, this.scene, portraitUrl, calm); this.scene.add(this.hero.group)
    const loader = new TextureLoader()

    // the screens fill in one by one after the first frame
    document.fonts.load('600 60px "Host Grotesk Variable"').catch(() => {}).then(() => cards.forEach((c, i) => this.setMap(i, 1, nameplate(c.title))))
    cards.forEach((c, i) => loader.load(c.img, t => this.setMap(i, 0, t)))

    const o = { signal: this.off.signal, passive: true }
    this.ro = new ResizeObserver(() => this.measure()); this.ro.observe(document.body)
    addEventListener('resize', () => this.measure(), o)
    addEventListener('pointermove', e => this.move(e), o)
    addEventListener('pointerdown', e => this.down(e), o)
    addEventListener('pointerup', e => this.up(e), o)
    addEventListener('pointercancel', () => (this.press = null), o)
    addEventListener('selectstart', e => this.press?.spin && e.preventDefault(), { signal: this.off.signal })
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()), o)
    this.measure()
  }

  private setMap(i: number, k: number, t: Texture) {
    t.anisotropy = 8
    const u = this.items[i].mats[k].uniforms
    u.map.value = t; u.ready.value = 1
  }

  set(s: StageState, jump = false) {
    this.state = s; this.bgTo.set(s.bg); this.fgTo.set(s.fg); this.panelTo.set(s.panel)
    this.hero.set({ light: s.light, pill: s.pill, rtl: s.rtl })
    if (s.open >= 0) this.last = s.open
    if (jump) { this.bg.copy(this.bgTo); this.fg.copy(this.fgTo); this.panel.copy(this.panelTo) }
  }

  measure() {
    const vw = innerWidth, vh = innerHeight, narrow = vw < NARROW
    if (vw !== this.view.vw || vh !== this.view.vh) {
      this.gl.setPixelRatio(Math.min(devicePixelRatio, narrow ? 1.75 : 2)); this.gl.setSize(vw, vh, false)
      this.cam.aspect = vw / vh; this.cam.updateProjectionMatrix()
    }
    const h = 2 * 14 * Math.tan(MathUtils.degToRad(17.5))
    this.view = { w: (h * vw) / vh, h, vw, vh, narrow }
    const a = document.getElementById('art')?.getBoundingClientRect()
    if (a) this.art = { x: ((a.left + a.width / 2) / vw - 0.5) * this.view.w, y: (0.5 - (a.top + scrollY + a.width / 2) / vh) * h, unit: ((a.width / 2) / vw) * this.view.w }
    sections.forEach((id, i) => {
      const r = document.getElementById(id)?.getBoundingClientRect()
      if (r) { this.tops[i] = r.top + scrollY; this.heights[i] = r.height }
    })
  }

  start() { if (!this.raf) { this.then = performance.now(); this.raf = requestAnimationFrame(this.loop) } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0 }
  dispose() { this.stop(); this.off.abort(); this.ro.disconnect(); this.gl.dispose() }
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    this.tick(Math.min((now - this.then) / 1000, 0.05)); this.then = now
  }

  // ---- pointer -------------------------------------------------------------
  private free = (e: Event) => this.state.open < 0 && !(e.target as Element).closest?.('a,button,select,dialog,header')
  private hit(e: PointerEvent) {
    this.ray.setFromCamera(new Vector2((e.clientX / this.view.vw) * 2 - 1, 1 - (e.clientY / this.view.vh) * 2), this.cam)
    const h = this.ray.intersectObjects(this.items.map(i => i.front))[0]
    return h ? this.items.findIndex(i => i.front === h.object) : -1
  }
  private move(e: PointerEvent) {
    if (e.pointerType !== 'touch') this.mouse.set((e.clientX / this.view.vw) * 2 - 1, 1 - (e.clientY / this.view.vh) * 2)
    if (this.press?.spin) { const dx = e.clientX - this.press.at; this.press.at = e.clientX; this.spin += dx * 0.007; this.spinV = dx * 0.4 }
    if (e.pointerType === 'touch') return
    const i = this.free(e) ? this.hit(e) : -1
    this.hovered = i; this.hooks.onHover(i, e.clientX, e.clientY)
  }
  private down(e: PointerEvent) { if (e.button === 0) this.press = { x: e.clientX, y: e.clientY, at: e.clientX, spin: this.free(e) && scrollY < this.view.vh * 0.6 && Math.abs((e.clientX / this.view.vw - 0.5) * this.view.w - this.art.x) < this.art.unit * 1.2 } }
  private up(e: PointerEvent) {
    const d = this.press; this.press = null
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || !this.free(e)) return
    const i = this.hit(e); if (i >= 0) this.hooks.onPick(i)
  }

  // ---- formations ----------------------------------------------------------
  /** Where a formation sits: beside the text on wide screens, above it on narrow ones. */
  private frame(fw: number, fh: number) {
    const { w, h, narrow } = this.view, sx = this.state.rtl ? -1 : 1
    return narrow
      ? { x: 0, y: h * 0.225, k: Math.min((w * 0.96) / fw, (h * 0.44) / fh), sx }
      : { x: sx * w * 0.24, y: -h * 0.03, k: Math.min((w * 0.5) / fw, (h * 0.84) / fh), sx }
  }

  /** How far the page has scrolled past the top of a section, in stage units: added to a formation, it moves with the page. */
  private rise(k: number) { return ((scrollY - this.tops[k]) / this.view.vh) * this.view.h }

  private form(n: number, i: number, o: Pose) {
    o.dim = 0
    const { w, h, narrow } = this.view, count = this.items.length
    if (n === 0) {
      // out of sight behind the portrait; they fly out from there on the way to the next section
      const f = this.frame(5, 7.6)
      o.p.set(f.x, narrow ? 0 : -h * 0.02, -3); o.q.identity(); o.s = 0.0001
    } else if (n === 1) {
      const f = this.frame(5, 7.6), u = clamp((this.scroll - this.tops[1] + this.view.vh * 0.4) / this.heights[1], 0, 1)
      o.q.setFromEuler(E.set(-0.98, 0, 0)).multiply(Q.setFromEuler(E.set(0, 0, f.sx * lerp(0.35, 1.05, u))))
      V.copy(Z).applyQuaternion(o.q).multiplyScalar((5.5 - i) * lerp(0.4, 0.62, Math.sin(u * Math.PI)) * f.k)
      o.p.set(f.x + V.x, f.y + V.y + (narrow ? this.rise(1) : 0), V.z); o.s = 1.05 * f.k
      // open the stack like a drawer at the layer the reader is pointing to
      this.items.forEach((it, j) => {
        if (it.peek < 0.001) return
        const V2 = j === i ? V.set(0.35 * f.sx, -1.25, 0).applyQuaternion(o.q) : V.copy(Z).applyQuaternion(o.q).multiplyScalar(j > i ? 0.75 : -0.6)
        o.p.addScaledVector(V2, it.peek * f.k)
        if (j !== i) o.dim = Math.max(o.dim, it.peek * 0.55)
      })
    } else if (n === 2) {
      const f = this.frame(5.6, narrow ? 3.7 : 6.6), span = Math.max(1, this.heights[2] - this.view.vh)
      const raw = clamp((this.scroll - this.tops[2]) / span, 0, 1) * (count - 1), near = Math.round(raw)
      const d = i - (near + Math.sign(raw - near) * 0.5 * Math.abs(2 * (raw - near)) ** 3) // rest on each project
      const a = d * 0.66 * f.sx, R = 3.3, on = 1 - smoothstep(Math.abs(d), 0, 1)
      // a spiral staircase on wide screens; a flat carousel on narrow ones, where the text sits below
      const y = narrow ? Math.min(Math.abs(d), 4) * 0.36 - 0.3 : -d * 1.12
      o.p.set(f.x + Math.sin(a) * R * f.k, f.y + y * f.k + (narrow ? Math.min(0, this.rise(2)) : 0), (Math.cos(a) * R - R + on * 0.8) * f.k)
      o.q.setFromEuler(E.set(0.02, a - 0.16 * f.sx * on, 0)); o.s = lerp(0.86, 1.5, on) * f.k * (narrow ? 1 - smoothstep(Math.abs(d), 3.6, 4.4) : 1) + 0.0001
    } else if (n === 3) {
      const cols = narrow ? 4 : 3, f = this.frame(narrow ? 11 : 9.3, narrow ? 5.4 : 7.9), l = this.items[i].lit
      Q.setFromEuler(E.set(0.06, -0.3 * f.sx, 0.03 * f.sx))
      V.set(((i % cols) - (cols - 1) / 2) * 2.72, ((count / cols - 1) / 2 - Math.floor(i / cols)) * 1.76, l * 1.5 - 0.5).applyQuaternion(Q).multiplyScalar(f.k)
      o.p.set(f.x + V.x, f.y + V.y + (narrow ? this.rise(3) : 0), V.z); o.q.copy(Q); o.s = lerp(0.72, 0.8, l) * f.k; o.dim = (1 - l) * 0.8
    } else if (narrow) {
      const top = i < 6 ? 1 : -1, j = (((i % 6) + this.t * 0.16 * top + 600) % 6) / 6 - 0.5
      o.p.set(j * w * 2.1, this.rise(4) + (top > 0 ? h * 0.325 : h * 0.5 - (this.heights[4] / this.view.vh - 0.17) * h), -Math.abs(j) * 2); o.q.setFromEuler(E.set(top * 0.15, -j * 1.4, top * 0.04)); o.s = w * 0.09
    } else {
      const a = (i / count) * Math.PI * 2 + this.t * 0.05
      o.p.set(Math.cos(a) * w * 0.395, this.rise(4) + Math.sin(a) * h * 0.375 + h * 0.012, Math.sin(a * 2 + 1) * 0.8)
      o.q.setFromEuler(E.set(Math.sin(a) * 0.4, -Math.cos(a) * 0.6, Math.sin(a * 3) * 0.06)); o.s = Math.min(w * 0.045, h * 0.075)
    }
  }

  tick(dt: number) {
    const { calm, view } = this, ease = (a: number, b: number, l: number) => (calm ? b : damp(a, b, l, dt))
    const target = sections.slice(1).reduce((s, _, k) => s + smoothstep(scrollY, this.tops[k + 1] - view.vh * 0.85, this.tops[k + 1] - view.vh * 0.1), 0)
    if (this.y < 0) { this.y = target; this.scroll = scrollY }
    this.y = ease(this.y, target, 6); this.scroll = ease(this.scroll, scrollY, 9)
    this.focus = ease(this.focus, this.state.open >= 0 ? 1 : 0, 5)
    if (!calm) {
      this.t += dt
      this.tilt.x = damp(this.tilt.x, this.mouse.x, 4, dt); this.tilt.y = damp(this.tilt.y, this.mouse.y, 4, dt)
    }
    this.spinV = calm ? 0 : damp(this.spinV, 0, 2, dt); if (!this.press?.spin) this.spin += this.spinV * dt
    const m = calm ? 1 : 1 - Math.exp(-6 * dt)
    this.bg.lerp(this.bgTo, m); this.fg.lerp(this.fgTo, m); this.panel.lerp(this.panelTo, m)
    this.root.rotation.set(-this.tilt.y * 0.06, this.tilt.x * 0.09, 0)

    // on narrow screens the light travels with its section too; between sections it glides to the next place
    const at = Math.max(0, this.tops.findLastIndex(y => y <= scrollY + view.vh * 0.5)), gap = this.tops[at] - scrollY
    const to = this.state.open >= 0 ? 0 : at === 4 ? gap : !view.narrow || !at ? 0 : at === 2 ? Math.max(0, gap) : gap
    if (at !== this.skyAt) { this.skyAt = at; this.skyGap = this.skyY - to }
    this.skyGap = ease(this.skyGap, 0, 5); this.skyY = to + this.skyGap
    if (this.sky) this.sky.style.transform = `translateY(${this.skyY.toFixed(1)}px)`

    // the opening scene rides up with the page, then folds away as the project screens fly out of it
    this.hero.update({
      dt, t: this.t, x: this.art.x, y: this.art.y + (this.scroll / view.vh) * view.h * 0.86, unit: this.art.unit, camera: 14,
      gone: Math.max(clamp(this.y * 2.3, 0, 1), this.focus), tiltX: this.tilt.x, tiltY: this.tilt.y, spin: this.spin, calm, narrow: view.narrow,
    })
    if (this.hero.ready && !this.told) { this.told = true; this.hooks.onReady() }

    const from = Math.min(3, Math.floor(this.y)), part = this.y - from, n = this.items.length
    this.items.forEach((it, i) => {
      it.lit = ease(it.lit, !this.state.lit || this.state.lit.includes(i) ? 1 : 0, 7)
      it.peek = ease(it.peek, this.state.peek === i && this.state.open < 0 ? 1 : 0, 6)
      it.hover = ease(it.hover, this.hovered === i ? 1 : 0, 10)
      const { A, B, F } = this
      this.form(from, i, A)
      if (part > 0.001) {
        const late = (i / (n - 1)) * 0.35, k = smoothstep(part, late, late + 0.65)
        this.form(from + 1, i, B)
        A.p.lerp(B.p, k); A.p.z += Math.sin(k * Math.PI) * 1.4 * (i % 2 ? 1 : -1); A.q.slerp(B.q, k)
        A.s = lerp(A.s, B.s, k) * (view.narrow && from ? 1 - 0.8 * Math.sin(k * Math.PI) : 1); A.dim = lerp(A.dim, B.dim, k)
      }
      if (this.focus > 0.001) {
        const sx = this.state.rtl ? -1 : 1, me = i === this.last
        if (me && !view.narrow) {
          F.p.set(-sx * view.w * 0.275, 0, 0.5); F.s = Math.min((view.w * 0.36) / W, (view.h * 0.7) / H)
          F.q.setFromEuler(E.set(-this.tilt.y * 0.25, sx * 0.28 + this.tilt.x * 0.3, -0.02 * sx)); A.dim *= 1 - this.focus
        } else { F.p.copy(A.p); F.p.z -= 7; F.p.y += (i % 2 ? 1 : -1) * 1.5; F.q.copy(A.q); F.s = A.s; A.dim = Math.max(A.dim, this.focus) }
        A.p.lerp(F.p, this.focus); A.q.slerp(F.q, this.focus); A.s = lerp(A.s, F.s, this.focus)
        it.g.visible = me ? !view.narrow || this.focus < 0.95 : this.focus < 0.97
      } else it.g.visible = true
      it.g.position.copy(A.p); it.g.quaternion.copy(A.q); it.g.scale.setScalar(A.s * (1 + it.hover * 0.07))
      it.mats.forEach(x => (x.uniforms.dim.value = A.dim * (1 - it.hover)))
    })
    this.gl.render(this.scene, this.cam)
  }
}
