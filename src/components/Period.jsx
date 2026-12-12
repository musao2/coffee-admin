import { useEffect, useRef, useState } from 'react'
import { LuCalendarDays, LuChevronLeft, LuChevronRight, LuX } from 'react-icons/lu'
import { MONTHS, dayKey, diffDays, isRange, rangeDays, rangeText, todayKey } from '../lib/period'

const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']
export const DEFAULT_OPTIONS = [[1, 'Bugun'], [7, '7 kun'], [30, '30 kun'], [365, 'Yil']]

// Tayyor davr tugmalari + kalendardan sana oralig'ini tanlash.
// value: son (oxirgi N kun) yoki { from, to }.
export default function Period({ value, onChange, options = DEFAULT_OPTIONS }) {
  const [open, setOpen] = useState(false)
  const range = isRange(value) ? value : null
  return (
    <div className="period">
      <div className="seg">
        {options.map(([d, l]) => <button key={d} className={value === d ? 'on' : ''} onClick={() => onChange(d)}>{l}</button>)}
        <button className={`period-cal-btn ${range ? 'on' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Kalendardan tanlash" aria-expanded={open}>
          <LuCalendarDays size={17} />
          {range ? <span>{rangeText(range)}</span> : <span className="hide-xs">Kalendar</span>}
        </button>
      </div>
      <span className="period-days" title="Filtrlanayotgan kunlar soni">
        {range ? `${rangeDays(range)} kun` : value === 1 ? '1 kun' : `${value} kun`}
      </span>
      {open && <RangePopover value={range} onClose={() => setOpen(false)} onApply={(r) => { onChange(r); setOpen(false) }} />}
    </div>
  )
}

function RangePopover({ value, onClose, onApply }) {
  const today = todayKey()
  const now = new Date()
  const start = value ? new Date(...value.to.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) : now
  const [cursor, setCursor] = useState({ y: start.getFullYear(), m: start.getMonth() })
  const [from, setFrom] = useState(value?.from || null)
  const [to, setTo] = useState(value?.to || null)
  const [hover, setHover] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('.period-cal-btn')) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [onClose])

  const pick = (k) => {
    if (!from || to) { setFrom(k); setTo(null); return }
    if (k < from) { setTo(from); setFrom(k) } else setTo(k)
  }

  // tanlov jarayonida sichqoncha turgan kungacha oraliqni oldindan ko'rsatamiz
  const end = to || (from && hover) || from
  const lo = from && end ? (from < end ? from : end) : null
  const hi = from && end ? (from < end ? end : from) : null
  const count = lo ? diffDays(lo, hi) + 1 : 0

  const first = new Date(cursor.y, cursor.m, 1)
  const lead = (first.getDay() + 6) % 7 // dushanbadan boshlanadi
  const dim = new Date(cursor.y, cursor.m + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => dayKey(new Date(cursor.y, cursor.m, i + 1)))]
  const isCurMonth = cursor.y === now.getFullYear() && cursor.m === now.getMonth()
  const move = (d) => setCursor(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() } })

  const quick = (n) => { const a = new Date(); a.setDate(a.getDate() - (n - 1)); setFrom(dayKey(a)); setTo(today); setCursor({ y: now.getFullYear(), m: now.getMonth() }) }
  const thisMonth = () => { setFrom(dayKey(new Date(now.getFullYear(), now.getMonth(), 1))); setTo(today); setCursor({ y: now.getFullYear(), m: now.getMonth() }) }
  const lastMonth = () => {
    const a = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    setFrom(dayKey(a)); setTo(dayKey(new Date(now.getFullYear(), now.getMonth(), 0))); setCursor({ y: a.getFullYear(), m: a.getMonth() })
  }

  return (
    <div className="period-pop" ref={ref} role="dialog" aria-label="Sana oralig‘ini tanlash">
      <div className="period-pop-head">
        <b>Sana oralig‘i</b>
        <button className="icon-btn sm" onClick={onClose} aria-label="Yopish"><LuX size={16} /></button>
      </div>
      <div className="period-quick">
        <button onClick={thisMonth}>Shu oy</button>
        <button onClick={lastMonth}>O‘tgan oy</button>
        <button onClick={() => quick(14)}>14 kun</button>
        <button onClick={() => quick(90)}>90 kun</button>
      </div>
      <div className="period-nav">
        <button className="icon-btn sm" onClick={() => move(-1)} aria-label="Oldingi oy"><LuChevronLeft size={18} /></button>
        <b>{MONTHS[cursor.m]} {cursor.y}</b>
        <button className="icon-btn sm" onClick={() => move(1)} disabled={isCurMonth} aria-label="Keyingi oy"><LuChevronRight size={18} /></button>
      </div>
      <div className="period-grid" onMouseLeave={() => setHover(null)}>
        {WEEKDAYS.map((w) => <span key={w} className="wd">{w}</span>)}
        {cells.map((k, i) => {
          if (!k) return <span key={`e${i}`} />
          const future = k > today
          const cls = [
            lo && k >= lo && k <= hi ? 'in' : '',
            k === lo ? 'start' : '',
            k === hi ? 'end' : '',
            k === today ? 'today' : '',
          ].join(' ')
          return (
            <button key={k} className={cls} disabled={future} onClick={() => pick(k)} onMouseEnter={() => setHover(k)}>
              {Number(k.slice(8))}
            </button>
          )
        })}
      </div>
      <div className="period-foot">
        <div className="period-summary">
          {!from ? <span className="muted">Boshlanish kunini tanlang</span>
            : !to ? <span><b>{rangeText({ from: lo, to: hi })}</b> · <span className="muted">tugash kunini tanlang</span></span>
              : <span><b>{rangeText({ from, to })}</b></span>}
          {count > 0 && <span className="period-count">{count} kun</span>}
        </div>
        <button className="btn btn-primary btn-sm" disabled={!from} onClick={() => onApply({ from: lo, to: hi })}>Qo‘llash</button>
      </div>
    </div>
  )
}
