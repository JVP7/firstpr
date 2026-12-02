import { useLayoutEffect, useRef } from 'react'

// Five petals around a free-floating ring. Each petal leaves a U-shaped valley, swells through a
// narrow neck, and ends in a true quarter-circle bulb, so there are no corners anywhere.
const PETALS = [
  { len: 1, lean: 0.06 },
  { len: 0.9, lean: -0.05 },
  { len: 1.04, lean: 0.1 },
  { len: 0.88, lean: 0 },
  { len: 0.96, lean: 0.07 },
]
const FLOWER = (() => {
  const step = (2 * Math.PI) / 5
  const KAPPA = 0.5523 // handle length that makes a cubic a quarter circle
  const pt = (r, a) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
  const add = (p, a, k) => [p[0] + Math.cos(a) * k, p[1] + Math.sin(a) * k]
  const curve = (...ps) => `C${ps.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')}`
  const across = Math.PI / 2 // angle offset from a radius to its tangent
  let d = ''
  PETALS.forEach(({ len, lean }, k) => {
    const a = k * step + lean
    const before = k * step - step / 2
    const after = k * step + step / 2
    const b = 12 * len
    const bulb = pt(48 * len - b, a)
    const [v1, v2, tip] = [pt(15, before), pt(15, after), pt(48 * len, a)]
    const [s1, s2] = [add(bulb, a + across, -b), add(bulb, a + across, b)]
    if (k === 0) d = `M${v1[0].toFixed(1)} ${v1[1].toFixed(1)}`
    d += curve(add(v1, before + across, 13), add(s1, a, -14), s1)
    d += curve(add(s1, a, KAPPA * b), add(tip, a + across, -KAPPA * b), tip)
    d += curve(add(tip, a + across, KAPPA * b), add(s2, a, KAPPA * b), s2)
    d += curve(add(s2, a, -14), add(v2, after + across, -13), v2)
  })
  return `${d}Z`
})()

// Resting spots as fractions of the viewport. Inner ones sit over the text on phones, so they hide there.
const FLOWERS = [
  { color: '#f2b937', x: 0.07, y: 0.22, size: 150, turn: 10 },
  { color: '#2e8b57', x: 0.88, y: 0.16, size: 165, turn: 40 },
  { color: '#d8338f', x: 0.12, y: 0.7, size: 175, turn: 70 },
  { color: '#4a6fc0', x: 0.9, y: 0.62, size: 155, turn: 20 },
  { color: '#d9d332', x: 0.34, y: 0.9, size: 115, turn: 55 },
  { color: '#6cc4d2', x: 0.68, y: 0.88, size: 130, turn: 5 },
  { color: '#d8338f', x: 0.62, y: 0.12, size: 100, turn: 30, inner: true },
  { color: '#2e8b57', x: 0.25, y: 0.44, size: 90, turn: 80, inner: true },
  { color: '#f2b937', x: 0.76, y: 0.42, size: 95, turn: 15, inner: true },
]

// Flowers ride a slow swell, get pushed and dragged by the cursor like a hand through water,
// and drift with scrolling, then ease back to their resting spot.
function Pond() {
  const refs = useRef([])

  useLayoutEffect(() => {
    const state = FLOWERS.map((_, i) => ({ ox: 0, oy: 0, vx: 0, vy: 0, phase: i * 1.7 }))
    let mouse = null, frame = 0

    const place = (t) => {
      const scale = Math.min(1, Math.max(0.45, innerWidth / 1200))
      FLOWERS.forEach((f, i) => {
        const s = state[i]
        const size = f.size * scale
        const hx = f.x * innerWidth - size / 2
        const hy = f.y * innerHeight - size / 2
        s.vx += (Math.sin(t * 0.5 + s.phase) * 10 - s.ox) * 0.004
        s.vy += (Math.cos(t * 0.4 + s.phase * 1.3) * 8 - s.oy) * 0.004
        if (mouse) {
          const dx = hx + size / 2 + s.ox - mouse.x
          const dy = hy + size / 2 + s.oy - mouse.y
          const dist = Math.hypot(dx, dy)
          const reach = size * 1.4
          if (dist > 0 && dist < reach) {
            const push = (1 - dist / reach) ** 2
            s.vx += (dx / dist) * push * 1.2 + mouse.dx * push * 0.08
            s.vy += (dy / dist) * push * 1.2 + mouse.dy * push * 0.08
          }
        }
        s.vx *= 0.96
        s.vy *= 0.96
        s.ox += s.vx
        s.oy += s.vy
        const spin = f.turn + Math.sin(t * 0.3 + s.phase) * 6 + s.vx * 1.5
        const el = refs.current[i]
        el.style.width = el.style.height = `${size}px`
        el.style.transform = `translate(${hx + s.ox}px, ${hy + s.oy}px) rotate(${spin}deg)`
      })
      if (mouse) mouse.dx = mouse.dy = 0
    }

    place(0)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const onResize = () => place(0)
      addEventListener('resize', onResize)
      return () => removeEventListener('resize', onResize)
    }

    const onMove = (e) => {
      mouse = { x: e.clientX, y: e.clientY, dx: mouse ? e.clientX - mouse.x : 0, dy: mouse ? e.clientY - mouse.y : 0 }
    }
    const onWheel = (e) => state.forEach((s, i) => { s.vy -= e.deltaY * (0.02 + i * 0.002) })
    const tick = (now) => {
      if (!document.hidden) place(now / 1000)
      frame = requestAnimationFrame(tick)
    }
    addEventListener('pointermove', onMove)
    addEventListener('wheel', onWheel, { passive: true })
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', onMove)
      removeEventListener('wheel', onWheel)
    }
  }, [])

  return (
    <div className="pond" aria-hidden="true">
      {FLOWERS.map((f, i) => (
        <svg key={i} ref={(el) => { refs.current[i] = el }} className={f.inner ? 'flower inner' : 'flower'} viewBox="0 0 100 100" overflow="visible"
          style={{ '--petal': f.color }}>
          <g fill="none" strokeLinejoin="round">
            <path className="petals" d={FLOWER} strokeWidth="4" />
            <path d={FLOWER} stroke="#fff" strokeOpacity="0.6" strokeWidth="1.2" />
            <circle className="petals" cx="50" cy="50" r="6" strokeWidth="3.5" />
          </g>
        </svg>
      ))}
    </div>
  )
}

export default function Programs() {
  return (
    <>
      <Pond />
      <div className="page-head">
        <h1>Programs</h1>
        <p>Paid and mentored open source programs you can work toward.</p>
      </div>
      <section className="coming-soon">
        <h2>Coming soon</h2>
      </section>
    </>
  )
}
