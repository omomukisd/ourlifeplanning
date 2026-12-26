import { useEffect, useMemo, useRef, useState } from 'react'
import { loanMonths, type LoanMonth } from '../engine/loan'
import type { Loan, Scenario } from '../engine/types'
import { man, manDetail, pct } from './format'

// 住宅ローンの月ごとの返済を、利息と元金に分けて見せる（グラフ＋年ごとの表、年をタップで12か月分）

const INTEREST = { label: '利息', color: 'var(--series-3)' }
const PRINCIPAL = { label: '元金', color: 'var(--series-1)' }

interface Props {
  loan: Loan
  scenario: Scenario
  startYear: number
}

export function LoanBreakdown({ loan, scenario, startYear }: Props) {
  const months = useMemo(() => loanMonths(loan, scenario, startYear, startYear + 60), [loan, scenario, startYear])
  const [open, setOpen] = useState<number | null>(null)
  if (months.length === 0) return null

  const now = new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()
  const current = months.find((m) => m.year * 12 + m.month - 1 >= nowIdx) ?? months[0]
  const totalInterest = months.reduce((a, m) => a + m.interest, 0)
  const totalPayment = months.reduce((a, m) => a + m.payment, 0)

  const years: { year: number; list: LoanMonth[] }[] = []
  for (const m of months) {
    const last = years[years.length - 1]
    if (last && last.year === m.year) last.list.push(m)
    else years.push({ year: m.year, list: [m] })
  }

  return (
    <div style={{ gridColumn: '1 / -1', marginTop: 8 }}>
      <div className="flabel" style={{ fontSize: 12, color: 'var(--ink-2)', margin: '0 0 8px' }}>
        シナリオ「{scenario.name}」{loan.followsMarketRate ? 'の金利上昇を含めて' : 'で'}計算
      </div>
      <div className="stat-grid" style={{ marginBottom: 12 }}>
        <div>
          <div className="label">{current.year}年{current.month}月の返済</div>
          <div className="value">{manDetail(current.payment)}</div>
        </div>
        <div>
          <div className="label">うち利息</div>
          <div className="value" style={{ color: 'var(--warn-ink, var(--warn))' }}>{manDetail(current.interest)}</div>
          <div className="sub">返済の{Math.round((current.interest / current.payment) * 100)}%</div>
        </div>
        <div>
          <div className="label">うち元金</div>
          <div className="value">{manDetail(current.principal)}</div>
        </div>
      </div>
      <LoanChart months={months} />
      <p className="note" style={{ margin: '6px 0 10px' }}>
        {months[0].year}年{months[0].month}月から完済までに払う額 {man(totalPayment)}（うち利息 {man(totalInterest)}）。名目の金額です。
      </p>
      <div className="table-scroll">
        <table className="cf loan-table">
          <thead>
            <tr><th>年</th><th>毎月の返済</th><th>利息</th><th>元金</th><th>年末残高</th></tr>
          </thead>
          <tbody>
            {years.map(({ year, list }) => {
              const avg = (k: 'payment' | 'interest' | 'principal') => list.reduce((a, m) => a + m[k], 0) / list.length
              const varies = list.some((m) => Math.abs(m.payment - list[0].payment) > 1)
              const isOpen = open === year
              return [
                <tr key={year} className="loan-year" onClick={() => setOpen(isOpen ? null : year)} aria-expanded={isOpen}>
                  <td><span className="caret">{isOpen ? '▾' : '▸'}</span>{year}年</td>
                  <td>{varies ? '〜' : ''}{m1(avg('payment'))}</td>
                  <td className="interest">{m1(avg('interest'))}</td>
                  <td>{m1(avg('principal'))}</td>
                  <td>{m0(list[list.length - 1].balance)}</td>
                </tr>,
                ...(isOpen ? list.map((m, mi) => (
                  <tr key={`${year}-${m.month}`} className="loan-month">
                    <td>{m.month}月{(mi === 0 || m.rate !== list[mi - 1].rate) && <span className="rate">{pct(m.rate)}</span>}</td>
                    <td>{num(m.payment)}</td>
                    <td className="interest">{num(m.interest)}</td>
                    <td>{num(m.principal)}</td>
                    <td>{m0(m.balance)}</td>
                  </tr>
                )) : []),
              ]
            })}
          </tbody>
        </table>
      </div>
      <p className="note" style={{ margin: '6px 0 0' }}>単位は万円。年をタップすると12か月分を円で表示します（「〜」はその年の途中で金額が変わるので平均）。</p>
    </div>
  )
}

const num = (v: number) => Math.round(v).toLocaleString('ja-JP')
const m1 = (v: number) => (v / 10_000).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const m0 = (v: number) => Math.round(v / 10_000).toLocaleString('ja-JP')
const yen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`

/** 月ごとの返済の積み上げ（下が利息、上が元金） */
function LoanChart({ months }: { months: LoanMonth[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (hover === null) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setHover(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [hover])

  const height = 180
  const pad = { top: 8, right: 8, bottom: 26, left: 44 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const n = months.length
  const maxY = Math.max(1, ...months.map((m) => m.payment))
  const step = niceStep(maxY)
  const yMax = Math.ceil(maxY / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= yMax + 1; v += step) ticks.push(v)
  const bw = innerW / n
  const x = (i: number) => pad.left + i * bw
  const y = (v: number) => pad.top + innerH - (v / yMax) * innerH

  // 各月を幅 bw の段にした階段状の面
  const area = (lo: (m: LoanMonth) => number, hi: (m: LoanMonth) => number) => {
    const top = months.flatMap((m, i) => [`${x(i)},${y(hi(m))}`, `${x(i + 1)},${y(hi(m))}`])
    const bottom = months.flatMap((m, i) => [`${x(i)},${y(lo(m))}`, `${x(i + 1)},${y(lo(m))}`]).reverse()
    return `M${top.join('L')}L${bottom.join('L')}Z`
  }

  const yearSpan = months[n - 1].year - months[0].year
  const every = yearSpan > 25 ? 10 : 5
  const xTicks = months
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => m.month === 1 && m.year % every === 0)

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((e.clientX - rect.left - pad.left) / bw)
    setHover(Math.min(n - 1, Math.max(0, i)))
  }
  const hv = hover !== null ? months[hover] : null
  const tooltipLeft = hover !== null ? Math.min(Math.max(0, x(hover) - 80), width - 180) : 0

  return (
    <div>
      <ul className="legend" aria-label="凡例">
        <li><span className="swatch" style={{ background: PRINCIPAL.color }} />{PRINCIPAL.label}</li>
        <li><span className="swatch" style={{ background: INTEREST.color }} />{INTEREST.label}</li>
      </ul>
      <div className="chart-wrap" ref={ref}>
        <svg
          height={height}
          role="img"
          aria-label="月々の返済の内訳（利息と元金）"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null) }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
              <text className="tick" x={pad.left - 6} y={y(t) + 4} textAnchor="end">{t === 0 ? '0' : `${+(t / 10_000).toFixed(1)}万`}</text>
            </g>
          ))}
          <path d={area(() => 0, (m) => m.interest)} fill={INTEREST.color} fillOpacity={0.85} />
          <path d={area((m) => m.interest, (m) => m.payment)} fill={PRINCIPAL.color} fillOpacity={0.85} />
          <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} stroke="var(--axis)" strokeWidth={1} />
          {xTicks.map(({ m, i }) => (
            <text key={m.year} className="tick" x={x(i)} y={height - 8} textAnchor="middle">{m.year}</text>
          ))}
          {hover !== null && (
            <line x1={x(hover) + bw / 2} x2={x(hover) + bw / 2} y1={pad.top} y2={pad.top + innerH} stroke="var(--ink-2)" strokeWidth={1} strokeDasharray="3 3" />
          )}
        </svg>
        {hv && (
          <div className="tooltip" style={{ left: tooltipLeft }}>
            <div className="t-title">{hv.year}年{hv.month}月（金利 {pct(hv.rate)}）</div>
            <div className="t-row"><span className="k"><Swatch color={PRINCIPAL.color} />元金</span><span>{yen(hv.principal)}</span></div>
            <div className="t-row"><span className="k"><Swatch color={INTEREST.color} />利息</span><span>{yen(hv.interest)}</span></div>
            <div className="t-row t-total"><span>返済額</span><span>{yen(hv.payment)}</span></div>
            <div className="t-row"><span className="k">返済後の残高</span><span>{man(hv.balance)}</span></div>
          </div>
        )}
      </div>
    </div>
  )
}

const Swatch = ({ color }: { color: string }) => (
  <span className="swatch" style={{ background: color, width: 8, height: 8, borderRadius: 2, display: 'inline-block' }} />
)

function niceStep(max: number): number {
  const raw = max / 4
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
}
