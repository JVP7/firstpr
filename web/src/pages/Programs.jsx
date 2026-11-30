// Five petals around a ring, each a cubic loop that leaves the ring narrow and swells into a round tip.
const LENGTHS = [1, 0.78, 1.06, 0.84, 0.94]
const FLOWER = (() => {
  const pt = (r, a) => `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`
  const step = (2 * Math.PI) / 5
  let d = `M${pt(12, -0.3)}`
  LENGTHS.forEach((len, k) => {
    const a = k * step + 0.12 * Math.sin(k * 2.3)
    const reach = 86 * len
    d += `C${pt(reach, a - 0.48)} ${pt(reach * 0.92, a + 0.62)} ${pt(12, a + 0.3)}`
    d += `Q${pt(10, a + step / 2)} ${pt(12, a + step - 0.3)}`
  })
  return `${d}Z`
})()

// Spots around the edges so the middle stays clear for the text.
const FLOWERS = [
  { color: '#f2b937', x: '4%', y: '6%', size: 140, turn: 10 },
  { color: '#2e8b57', x: '78%', y: '-4%', size: 150, turn: 40 },
  { color: '#d8338f', x: '-2%', y: '58%', size: 160, turn: 70 },
  { color: '#4a6fc0', x: '80%', y: '50%', size: 145, turn: 20 },
  { color: '#d9d332', x: '24%', y: '76%', size: 105, turn: 55 },
  { color: '#6cc4d2', x: '60%', y: '74%', size: 120, turn: 5 },
]

function Flower({ color, x, y, size, turn }) {
  return (
    <svg className="flower" viewBox="0 0 100 100" overflow="visible" width={size} height={size} aria-hidden="true"
      style={{ left: x, top: y, transform: `rotate(${turn}deg)` }}>
      <g fill="none" strokeLinejoin="round">
        <path d={FLOWER} stroke={color} strokeWidth="4" />
        <path d={FLOWER} stroke="#fff" strokeOpacity="0.6" strokeWidth="1.2" />
        <circle cx="50" cy="50" r="5" stroke={color} strokeWidth="3" />
      </g>
    </svg>
  )
}

export default function Programs() {
  return (
    <>
      <div className="page-head">
        <h1>Programs</h1>
        <p>Paid and mentored open source programs you can work toward.</p>
      </div>
      <section className="coming-soon">
        {FLOWERS.map((f) => <Flower key={f.color} {...f} />)}
        <h2>Coming soon</h2>
      </section>
    </>
  )
}
