/**
 * The opening scene, in real 3D: the portrait sits inside a dish, two rings turn around it like a
 * gyroscope, code blocks ride the tilted ring (in front of the portrait, then behind it), and a thick
 * glass editor window types itself. Sizes are in units of the outer ring's radius.
 */
import {
  CanvasTexture, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, InstancedMesh, MathUtils, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, PointLight, PMREMGenerator, Quaternion, Scene, ShaderMaterial,
  Shape, ShapeGeometry, SphereGeometry, TextureLoader, TorusGeometry, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type HeroLook = { light: boolean; pill: string; rtl: boolean }
type Frame = { dt: number; t: number; x: number; y: number; unit: number; camera: number; gone: number; tiltX: number; tiltY: number; spin: number; calm: boolean; narrow: boolean }

const { damp, lerp, smoothstep } = MathUtils
const MONO = '"JetBrains Mono Variable", ui-monospace, Menlo, monospace'
const DISH = 0.86, PERSON = 2.06, LIFT = 0.1 // size of the dish, and size and height of the portrait inside it
const ORBIT = 1.02

const looks = {
  dark: { card: '#191b2a', bar: '#222539', line: '#34384f', code: '#cdd2e6', key: '#a5a8ff', text: '#7ee29a', faint: '#8d93ad', dish: '#2b2e63', side: '#2a2d44', metal: '#a9acf5', bead: '#8f93e6', block: ['#4a45e0', '#262a45', '#262a45', '#4a45e0'], glyph: ['#ffffff', '#b9bbff', '#b9bbff', '#ffffff'], env: 0.3, sun: 0.75 },
  light: { card: '#ffffff', bar: '#f4f5fb', line: '#e0e3ef', code: '#465069', key: '#4f46e5', text: '#2f8f43', faint: '#6b7390', dish: '#c3c8fb', side: '#cfd4f0', metal: '#b9bcf8', bead: '#7d7af0', block: ['#4a45e0', '#f3f4ff', '#f3f4ff', '#4a45e0'], glyph: ['#ffffff', '#4f46e5', '#4f46e5', '#ffffff'], env: 0.42, sun: 0.8 },
}
const GLYPHS = ['</>', '{ }', 'TS', 'JSX']

/** The code, as coloured pieces: [text, colour]. */
const CODE: [string, 'key' | 'code' | 'text'][][] = [
  [['const', 'key'], [' dev = {', 'code']],
  [['  name: ', 'code'], ['"Meriam Mhadhbi"', 'text'], [',', 'code']],
  [['  stack: ', 'code'], ['"React / Next.js"', 'text'], [',', 'code']],
  [['  status: ', 'code'], ['"Open to work"', 'text']],
  [['}', 'code']],
]
const LENGTH = CODE.flat().reduce((n, [s]) => n + s.length, 0)

const rounded = (w: number, h: number, r: number) => {
  const s = new Shape(), x = w / 2, y = h / 2
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false)
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}
/** The printed face: exact colours, with a soft band of light that slides across as the plate turns. */
const printed = (map: CanvasTexture) => new ShaderMaterial({
  uniforms: { map: { value: map }, gloss: { value: 0.1 } },
  vertexShader: 'varying vec2 vUv; varying vec3 n; void main(){ vUv = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform float gloss; varying vec2 vUv; varying vec3 n;
    void main(){ float b = vUv.x + vUv.y * 0.5 - 1.02 + n.x * 2.4;
      gl_FragColor = vec4(texture2D(map, vUv).rgb + gloss * smoothstep(0.34, 0.0, abs(b)), 1.0); }`,
})
/** A thick plate with polished, bevelled edges and a printed face. */
const plate = (w: number, h: number, r: number, depth: number, face: ShaderMaterial, body: MeshPhysicalMaterial) => {
  const g = new Group(), b = depth * 0.28, shape = rounded(w - b * 2, h - b * 2, r - b)
  const solid = new Mesh(new ExtrudeGeometry(shape, { depth: depth - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 20 }).translate(0, 0, -depth + b), body)
  const front = new ShapeGeometry(shape, 20), p = front.attributes.position, uv = front.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5)
  const print = new Mesh(front, face); print.position.z = 0.0015
  g.add(solid, print)
  return g
}
const surface = (o = {}) => new MeshPhysicalMaterial({ roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, ...o })
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const texture = (c: HTMLCanvasElement) => { const t = new CanvasTexture(c); t.anisotropy = 8; return t }

/** A soft shadow that hangs just behind a piece. */
const shade = (w: number, h: number, r: number, blur: number, mat: MeshBasicMaterial) => {
  const px = 200, pad = blur * 2.2, c = canvas(Math.ceil((w + pad * 2) * px), Math.ceil((h + pad * 2) * px)), x = c.getContext('2d')!
  x.shadowColor = '#fff'; x.shadowBlur = blur * px; x.shadowOffsetX = 4000; x.beginPath(); x.roundRect(pad * px - 4000, pad * px, w * px, h * px, r * px); x.fill()
  mat.alphaMap = null; mat.map = texture(c)
  return new Mesh(new PlaneGeometry(w + pad * 2, h + pad * 2), mat)
}

export class Hero3D {
  readonly group = new Group()
  ready = false
  private look: HeroLook = { light: false, pill: '', rtl: false }
  private pal = looks.dark
  private body = new Group(); private gyro = new Group(); private orbit = new Group(); private beads: InstancedMesh; 
  private dish = surface({ roughness: 0.55 }); private metal = new MeshPhysicalMaterial({ metalness: 1, roughness: 0.18 }); private bead = surface()
  private codeCanvas = canvas(1168, 688); private codeMap = texture(this.codeCanvas)
  private codeFace = printed(this.codeMap); private windowBody = surface(); private window: Group
  private pill = new Group(); private pillBody = surface()
  private blocks: { g: Group; box: MeshPhysicalMaterial; glyph: MeshBasicMaterial; at: number }[] = []
  private shadows = [0, 1, 2].map(() => new MeshBasicMaterial({ transparent: true, depthWrite: false }))
  private typed = 0; private drawn = -1; private intro = 0
  private sun = new DirectionalLight('#ffffff', 1.5)

  constructor(gl: WebGLRenderer, scene: Scene, portraitUrl: string, private calm: boolean) {
    const pmrem = new PMREMGenerator(gl); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose()
    const pink = new PointLight('#ff6fb1', 5, 0, 1.6), blue = new PointLight('#5a7bff', 6, 0, 1.6)
    this.sun.position.set(-3, 5, 6); pink.position.set(1.7, -0.6, 1.3); blue.position.set(-1.7, 1.1, 1.1)
    this.group.add(this.body, this.sun, pink, blue)

    // dish and portrait
    const dish = new Mesh(new CylinderGeometry(DISH, DISH * 0.94, 0.1, 96), this.dish)
    dish.rotation.x = Math.PI / 2; dish.position.z = -0.12
    const rim = new Mesh(new TorusGeometry(DISH, 0.02, 20, 128), this.metal); rim.position.z = -0.065
    const map = new TextureLoader().load(portraitUrl, () => (this.ready = true)); map.anisotropy = 8
    const person = new Mesh(new PlaneGeometry(PERSON, PERSON), new ShaderMaterial({
      transparent: true, uniforms: { map: { value: map } },
      vertexShader: 'varying vec2 vUv; varying vec2 p; void main(){ vUv = uv; p = position.xy + vec2(' + (0.01 * PERSON).toFixed(3) + ', ' + LIFT.toFixed(3) + '); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec2 p;
        void main(){ vec4 t = texture2D(map, vUv); float d = length(p), a = fwidth(d);
          float alpha = t.a * (p.y > 0.0 ? 1.0 : 1.0 - smoothstep(${(DISH - 0.018).toFixed(3)} - a, ${(DISH - 0.018).toFixed(3)} + a, d)); // follows the rim below
          if (alpha < 0.02) discard; gl_FragColor = vec4(t.rgb, alpha); }`,
    }))
    person.position.set(0.01 * PERSON, LIFT, 0.0)
    this.body.add(dish, rim, person)

    // outer ring: the dashes of the original, as a string of beads
    const N = 96, m = new Matrix4(), q = new Quaternion(), z = new Vector3(0, 0, 1)
    this.beads = new InstancedMesh(new SphereGeometry(1, 12, 10), this.bead, N)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      this.beads.setMatrixAt(i, m.compose(new Vector3(Math.cos(a), Math.sin(a), 0), q.setFromAxisAngle(z, a), new Vector3(0.0042, 0.0145, 0.0042)))
    }
    this.gyro.add(this.beads)

    // tilted ring that carries the blocks
    const track = new Mesh(new TorusGeometry(ORBIT, 0.0065, 12, 160), this.metal); track.rotation.x = Math.PI / 2
    this.orbit.add(track)
    const cube = new RoundedBoxGeometry(0.235, 0.235, 0.16, 6, 0.052)
    GLYPHS.forEach((_, i) => {
      const box = surface({ roughness: 0.22 }), glyph = new MeshBasicMaterial({ transparent: true, depthWrite: false }), g = new Group()
      const mark = new Mesh(new PlaneGeometry(0.2, 0.2), glyph); mark.position.z = 0.0815
      const back = mark.clone(); back.rotation.y = Math.PI; back.position.z = -0.0815
      g.add(new Mesh(cube, box), mark, back); this.orbit.add(g)
      this.blocks.push({ g, box, glyph, at: (i / GLYPHS.length) * Math.PI * 2 + 0.5 })
    })

    this.window = plate(1.12, 0.66, 0.07, 0.075, this.codeFace, this.windowBody)
    const under = shade(1.08, 0.63, 0.085, 0.12, this.shadows[0]); under.position.set(0.02, -0.075, -0.16); this.window.add(under)
    const behind = shade(DISH * 2, DISH * 2, DISH, 0.16, this.shadows[1]); behind.position.set(0.02, -0.1, -0.3); this.body.add(behind)
    this.body.add(this.gyro, this.orbit, this.window, this.pill)
    if (calm) { this.typed = LENGTH; this.intro = 1 }
    document.fonts.load(`500 40px ${MONO}`).catch(() => {}).then(() => { this.drawn = -1; this.dress() })
  }

  set(look: HeroLook) {
    if (look.light === this.look.light && look.pill === this.look.pill && look.rtl === this.look.rtl) return
    this.look = look; this.pal = look.light ? looks.light : looks.dark; this.dress()
  }

  /** Repaint everything that depends on the theme or the language. */
  private dress() {
    const c = this.pal
    this.dish.color.set(c.dish); this.metal.color.set(c.metal); this.bead.color.set(c.bead)
    this.codeFace.uniforms.gloss.value = this.look.light ? 0.05 : 0.1; this.windowBody.color.set(c.side); this.pillBody.color.set(c.side); this.sun.intensity = c.sun; this.drawn = -1
    ;[this.dish, this.metal, this.bead, this.windowBody, this.pillBody].forEach(m => (m.envMapIntensity = c.env * (m === this.metal ? 1.8 : 1)))
    this.shadows.forEach(m => { m.color.set(this.look.light ? '#2a2c6e' : '#03040c'); m.opacity = this.look.light ? 0.3 : 0.6 })
    this.blocks.forEach((b, i) => {
      b.box.color.set(c.block[i]); b.box.envMapIntensity = c.env * 1.3
      const k = canvas(256, 256), x = k.getContext('2d')!
      x.fillStyle = c.glyph[i]; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.letterSpacing = '1px' /* no ligatures */; x.font = `800 ${[112, 120, 146, 112][i]}px ${MONO}`; x.fillText(GLYPHS[i], 128, 134)
      b.glyph.map?.dispose(); b.glyph.map = texture(k); b.glyph.needsUpdate = true
    })
    this.paintPill()
  }

  private paintPill() {
    if (!this.look.pill) return
    const c = this.pal, ar = this.look.rtl, H = 160, font = `500 62px ${ar ? '"Alexandria Variable", ' : ''}${MONO}`
    const probe = canvas(1, 1).getContext('2d')!; probe.font = font
    const w = Math.ceil(probe.measureText(this.look.pill).width) + 196, k = canvas(w, H), x = k.getContext('2d')!
    x.fillStyle = c.card; x.fillRect(0, 0, w, H)
    const dot = ar ? w - 78 : 78
    x.fillStyle = 'rgba(79,191,103,.3)'; x.beginPath(); x.arc(dot, H / 2, 30, 0, 7); x.fill()
    x.fillStyle = '#4fbf67'; x.beginPath(); x.arc(dot, H / 2, 17, 0, 7); x.fill()
    x.font = font; x.fillStyle = this.look.light ? '#12142a' : '#f2f3ff'; x.textBaseline = 'middle'; x.textAlign = ar ? 'right' : 'left'
    x.direction = ar ? 'rtl' : 'ltr'; x.fillText(this.look.pill, ar ? w - 128 : 128, H / 2 + 4)
    this.pill.clear()
    const h = 0.17; this.pill.userData.w = (w / H) * h
    this.pill.add(plate(this.pill.userData.w, h, h / 2 - 0.001, 0.07, printed(texture(k)), this.pillBody))
    const under = shade(this.pill.userData.w, h, h / 2, 0.07, this.shadows[2]); under.position.set(0.01, -0.04, -0.1); this.pill.add(under)
  }

  private paintCode(count: number, caret: boolean) {
    const c = this.pal, x = this.codeCanvas.getContext('2d')!, { width: w, height: h } = this.codeCanvas
    x.fillStyle = c.card; x.fillRect(0, 0, w, h); x.fillStyle = c.bar; x.fillRect(0, 0, w, 138); x.fillStyle = c.line; x.fillRect(0, 137, w, 3)
    ;['#e5746c', '#f2c04a', '#68cf9b'].forEach((d, i) => { x.fillStyle = d; x.beginPath(); x.arc(78 + i * 60, 72, 19, 0, 7); x.fill() })
    x.textBaseline = 'middle'; x.fillStyle = c.faint; x.font = `500 44px ${MONO}`; x.fillText('meriam.js', 262, 75)
    x.font = `500 47px ${MONO}`
    const step = x.measureText('0').width; let left = count, end: [number, number] = [70, 214]
    CODE.forEach((row, r) => {
      let col = 0; const y = 214 + r * 84
      for (const [s, tone] of row) {
        const part = s.slice(0, Math.max(0, left)); left -= s.length
        if (!part) break
        x.fillStyle = c[tone]; x.fillText(part, 70 + col * step, y); col += part.length; end = [70 + col * step, y]
      }
    })
    if (caret) { x.fillStyle = c.key; x.fillRect(end[0] + 5, end[1] - 29, 5, 56) }
    this.codeMap.needsUpdate = true
  }

  update(f: Frame) {
    const { dt, t, gone, calm } = f, g = this.group
    g.visible = gone < 0.995
    if (!g.visible) return
    if (this.ready && !calm) this.intro = damp(this.intro, 1, 2.1, dt)
    const i = this.intro, shut = smoothstep(gone, 0, 1), open = gone * gone
    g.position.set(f.x, f.y, 0); g.scale.setScalar(f.unit * lerp(1, 0.02, shut))
    g.rotation.set(-f.tiltY * 0.2, f.tiltX * 0.32, 0)

    // `near` keeps a piece where it belongs on screen however far it comes towards the camera
    const near = (px: number, py: number, pz: number, o: Group) => {
      const k = (f.camera - pz * f.unit) / f.camera
      o.position.set(((f.x + px * f.unit) * k - f.x) / f.unit, ((f.y + py * f.unit) * k - f.y) / f.unit, pz); o.scale.setScalar(k)
    }
    const late = (from: number) => smoothstep(i, from, 1)

    this.gyro.rotation.set(0.26 * Math.sin(t * 0.42) + (1 - i) * 2.4 + shut * 1.6, 0.34 * Math.sin(t * 0.31 + 1) + f.spin * 0.35, t * 0.05)
    this.gyro.scale.setScalar(lerp(0.5, 1, i) + open * 0.6)
    this.orbit.rotation.set(0.4 + 0.05 * Math.sin(t * 0.5) - (1 - i) * 1.3, 0, -0.2 + 0.04 * Math.sin(t * 0.37))
    this.orbit.position.y = -0.09 // chest height, clear of the face
    this.orbit.scale.setScalar(lerp(0.4, 1, i) + open * 0.5)
    this.blocks.forEach((b, n) => {
      const a = b.at + t * 0.22 + f.spin
      b.g.position.set(Math.sin(a) * ORBIT, 0.13, Math.cos(a) * ORBIT)
      b.g.rotation.set(-0.36 + 0.14 * Math.sin(t * 0.9 + n), 0.42 * Math.sin(t * 0.55 + n * 1.7), 0.16 + 0.1 * Math.sin(t * 0.7 + n * 2))
    })

    near(f.narrow ? -0.56 : this.look.rtl ? -0.6 : -0.76, -0.84 + 0.014 * Math.sin(t * 0.8) - (1 - late(0.25)) * 0.6, 1.1 + open * 1.2, this.window)
    this.window.rotation.set(0.05 + f.tiltY * -0.06, 0.2 + f.tiltX * 0.1 + (1 - late(0.25)) * 1.1, 0.025)
    this.window.scale.multiplyScalar(Math.max(0.001, late(0.15)))
    const w = this.pill.userData.w ?? 1
    near(1.05 - w / 2, 0.94 + 0.012 * Math.sin(t * 0.9 + 2), 0.5 + open, this.pill)
    this.pill.rotation.set(-0.04, -0.2 + f.tiltX * 0.08, -0.02); this.pill.scale.multiplyScalar(Math.max(0.001, late(0.5)))

    // type the code once the window has arrived, then blink the caret
    if (!calm && i > 0.75) this.typed = Math.min(LENGTH, this.typed + dt * 34)
    const count = Math.floor(this.typed), caret = !calm && (count < LENGTH || t % 1.1 < 0.6), key = count * 2 + +caret
    if (key !== this.drawn) { this.drawn = key; this.paintCode(count, caret) }
  }
}
