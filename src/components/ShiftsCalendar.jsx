import { useEffect, useMemo, useState } from 'react'
import { LuAlertCircle, LuCalendar, LuChevronLeft, LuChevronRight, LuStore } from 'react-icons/lu'
import { supabase } from '../lib/supabase'
import { errText, num, som } from '../lib/format'

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const MONTHS_GEN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']

const pad2 = (n) => String(n).padStart(2, '0')
const toDayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const parseDayKey = (v) => {
  if (!v) return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : toDayKey(d)
}
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '')
const dur = (a, b) => {
  const m = Math.max(0, Math.round(((b ? new Date(b) : new Date()) - new Date(a)) / 60000))
  return m < 60 ? `${m} daq` : `${Math.floor(m / 60)} soat ${m % 60} daq`
}
const formatUzDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return `${d}-${MONTHS_GEN[m - 1]} ${y}`
}

export default function ShiftsCalendar({ cafe = '', cafeName = '' }) {
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonth = now.getMonth()
  const todayKey = toDayKey(now)

  const [cursor, setCursor] = useState({ year: curYear, month: curMonth })
  const [selectedKey, setSelectedKey] = useState(todayKey)
  const [shifts, setShifts] = useState([])
  const [dailyStats, setDailyStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const isCurrentMonth = cursor.year === curYear && cursor.month === curMonth

  // Tanlangan oyning 1-kunidan bugungacha bo'lgan kunlar soni (+3 zaxira tun yarmidan o'tgan smenalar uchun)
  const calDays = useMemo(() => {
    const monthStart = new Date(cursor.year, cursor.month, 1)
    const todayStart = new Date(curYear, curMonth, now.getDate())
    return Math.max(1, Math.round((todayStart - monthStart) / 86400000) + 3)
  }, [cursor.year, cursor.month, curYear, curMonth, todayKey]) // eslint-disable-line

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const shiftsPromise = supabase.rpc('admin_shifts', { p_days: calDays, p_cafe: cafe || null })
        const statsPromise = !cafe ? supabase.rpc('admin_stats', { p_days: calDays }) : Promise.resolve(null)
        const [shiftsRes, statsRes] = await Promise.all([shiftsPromise, statsPromise])
        if (cancelled) return
        if (shiftsRes.error) {
          setError(errText(shiftsRes.error))
          setShifts([])
          setDailyStats(null)
        } else {
          setShifts(shiftsRes.data || [])
          setDailyStats(!cafe && statsRes && !statsRes.error ? (statsRes.data?.daily || []) : null)
        }
      } catch (e) {
        if (!cancelled) setError(errText(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [calDays, cafe])

  const monthPrefix = `${cursor.year}-${pad2(cursor.month + 1)}`
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate()

  // Kunlar bo'yicha to'liq savdo va smena ma'lumotlarini jamlash
  const { byDay, monthPaid, monthCount, monthExpenses, monthShifts, bestDay, avgDayPaid, maxDayPaid } = useMemo(() => {
    const map = new Map()
    const ensure = (k) => {
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          shifts: [],
          shiftPaid: 0,
          shiftCount: 0,
          expenses: 0,
          hasOpen: false,
          paid: 0,
          count: 0,
          coffees: null,
          freeGiven: null,
        })
      }
      return map.get(k)
    }

    for (const s of shifts) {
      const k = parseDayKey(s.opened_at)
      if (!k.startsWith(monthPrefix)) continue
      const entry = ensure(k)
      entry.shifts.push(s)
      entry.shiftPaid += Number(s.paid || 0)
      entry.shiftCount += Number(s.count || 0)
      entry.expenses += Number(s.expenses || 0)
      if (s.is_open) entry.hasOpen = true
    }

    const useStats = dailyStats !== null && !cafe
    if (useStats) {
      for (const d of dailyStats) {
        const k = parseDayKey(d.day)
        if (!k.startsWith(monthPrefix)) continue
        const entry = ensure(k)
        entry.paid = Number(d.paid || 0)
        entry.count = Number(d.cnt || 0)
        entry.coffees = Number(d.coffees || 0)
        entry.freeGiven = Number(d.free_given || 0)
      }
    } else {
      for (const entry of map.values()) {
        entry.paid = entry.shiftPaid
        entry.count = entry.shiftCount
      }
    }

    let totalPaid = 0
    let totalCount = 0
    let totalExpenses = 0
    let totalShifts = 0
    let top = null

    for (const entry of map.values()) {
      entry.shifts.sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at))
      totalPaid += entry.paid
      totalCount += entry.count
      totalExpenses += entry.expenses
      totalShifts += entry.shifts.length
      if (entry.paid > 0 && (!top || entry.paid > top.paid)) top = entry
    }

    const elapsedDays = isCurrentMonth ? now.getDate() : daysInMonth
    return {
      byDay: map,
      monthPaid: totalPaid,
      monthCount: totalCount,
      monthExpenses: totalExpenses,
      monthShifts: totalShifts,
      bestDay: top,
      avgDayPaid: elapsedDays > 0 ? totalPaid / elapsedDays : 0,
      maxDayPaid: top?.paid || 1,
    }
  }, [shifts, dailyStats, cafe, monthPrefix, isCurrentMonth, daysInMonth, todayKey]) // eslint-disable-line

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1)
    const lead = (first.getDay() + 6) % 7
    const total = Math.ceil((lead + daysInMonth) / 7) * 7
    const list = []
    for (let i = 0; i < total; i++) {
      const d = new Date(cursor.year, cursor.month, 1 - lead + i)
      const key = toDayKey(d)
      const inMonth = d.getMonth() === cursor.month && d.getFullYear() === cursor.year
      list.push({
        key,
        dateNum: d.getDate(),
        inMonth,
        isToday: key === todayKey,
        isFuture: key > todayKey,
        data: inMonth ? (byDay.get(key) || null) : null,
      })
    }
    return list
  }, [cursor.year, cursor.month, daysInMonth, todayKey, byDay])

  const goPrev = () => {
    setCursor((c) => {
      const m = c.month === 0 ? 11 : c.month - 1
      const y = c.month === 0 ? c.year - 1 : c.year
      const nextIsCurrent = y === curYear && m === curMonth
      setSelectedKey(nextIsCurrent ? todayKey : null)
      return { year: y, month: m }
    })
  }

  const goNext = () => {
    if (isCurrentMonth) return
    setCursor((c) => {
      const m = c.month === 11 ? 0 : c.month + 1
      const y = c.month === 11 ? c.year + 1 : c.year
      const nextIsCurrent = y === curYear && m === curMonth
      setSelectedKey(nextIsCurrent ? todayKey : null)
      return { year: y, month: m }
    })
  }

  const goToday = () => {
    setCursor({ year: curYear, month: curMonth })
    setSelectedKey(todayKey)
  }

  const selectedDay = selectedKey && selectedKey.startsWith(monthPrefix)
    ? (byDay.get(selectedKey) || { key: selectedKey, shifts: [], paid: 0, count: 0, expenses: 0, coffees: null, freeGiven: null, hasOpen: false })
    : null

  return (
    <section className="panel cal-panel">
      <div className="panel-head cal-head">
        <div className="cal-title">
          <h3><LuCalendar size={18} /> Kunlik savdo kalendari</h3>
          {cafeName && <span className="tag">{cafeName}</span>}
        </div>
        <div className="cal-nav">
          {(!isCurrentMonth || selectedKey !== todayKey) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={goToday}>Bugun</button>
          )}
          <button type="button" className="icon-btn sm" onClick={goPrev} aria-label="Oldingi oy"><LuChevronLeft size={16} /></button>
          <b className="cal-month">{MONTHS[cursor.month]} {cursor.year}</b>
          <button type="button" className="icon-btn sm" onClick={goNext} disabled={isCurrentMonth} aria-label="Keyingi oy"><LuChevronRight size={16} /></button>
        </div>
      </div>

      <div className="cal-summary">
        <div className="cal-sum-item dark">
          <span>Oylik savdo</span>
          <b className="num">{loading ? '…' : som(monthPaid)}</b>
        </div>
        <div className="cal-sum-item">
          <span>Cheklar</span>
          <b className="num">{loading ? '…' : `${num(monthCount)} ta`}</b>
        </div>
        <div className="cal-sum-item">
          <span>Smenalar</span>
          <b className="num">{loading ? '…' : `${num(monthShifts)} ta`}</b>
        </div>
        <div className="cal-sum-item">
          <span>Xarajat</span>
          <b className="num">{loading ? '…' : som(monthExpenses)}</b>
        </div>
        <div className="cal-sum-item">
          <span>Kunlik o‘rtacha</span>
          <b className="num">{loading ? '…' : som(avgDayPaid)}</b>
        </div>
        {bestDay && (
          <button type="button" className="cal-sum-item best" onClick={() => setSelectedKey(bestDay.key)}>
            <span>Eng yuqori kun ({Number(bestDay.key.slice(8))}-{MONTHS_GEN[cursor.month]})</span>
            <b className="num">{som(bestDay.paid)}</b>
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '0 16px 12px' }}>
          <div className="alert err"><LuAlertCircle size={18} />{error}</div>
        </div>
      )}

      <div className="cal-scroll">
        <div className="cal-grid">
          {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
          {cells.map((cell) => {
            if (!cell.inMonth) {
              return (
                <div key={cell.key} className="cal-day is-out">
                  <span className="cal-dnum">{cell.dateNum}</span>
                </div>
              )
            }
            const d = cell.data
            const paid = d?.paid || 0
            const count = d?.count || 0
            const shiftsLen = d?.shifts?.length || 0
            const hasActivity = paid > 0 || shiftsLen > 0
            const isSelected = selectedKey === cell.key
            const pct = paid > 0 ? Math.max(6, Math.round((paid / maxDayPaid) * 100)) : 0

            return (
              <button
                key={cell.key}
                type="button"
                disabled={cell.isFuture}
                onClick={() => setSelectedKey(cell.key)}
                className={[
                  'cal-day',
                  cell.isToday && 'is-today',
                  cell.isFuture && 'is-future',
                  isSelected && 'is-selected',
                  paid > 0 && 'has-sales',
                ].filter(Boolean).join(' ')}
              >
                <div className="cal-dtop">
                  <span className="cal-dnum">{cell.dateNum}</span>
                  {cell.isToday && <span className="cal-today-pill">Bugun</span>}
                  {d?.hasOpen && <span className="cal-open-dot" title="Ochiq smena bor" />}
                </div>
                <div className="cal-dmain">
                  {cell.isFuture ? (
                    <span className="cal-zero">—</span>
                  ) : hasActivity ? (
                    <>
                      <b className="cal-amt num">{num(paid)} <small>so'm</small></b>
                      <span className="cal-meta num">
                        {num(count)} chek{shiftsLen > 0 ? ` · ${shiftsLen} sm` : ''}
                      </span>
                    </>
                  ) : (
                    <span className="cal-zero">0 so'm</span>
                  )}
                </div>
                {pct > 0 && <span className="cal-bar"><i style={{ width: `${pct}%` }} /></span>}
              </button>
            )
          })}
        </div>
      </div>

      {selectedDay ? (
        <div className="cal-detail">
          <div className="cal-detail-head">
            <div className="row wrap" style={{ gap: 8 }}>
              <b>{formatUzDate(selectedDay.key)}</b>
              {selectedDay.key === todayKey && <span className="tag on">Bugun</span>}
              {selectedDay.hasOpen && <span className="tag amber">ochiq smena</span>}
            </div>
            <span className="muted small">
              {selectedDay.shifts.length > 0 ? `${selectedDay.shifts.length} ta smena` : 'Smena yo‘q'}
            </span>
          </div>

          <div className="cal-detail-stats">
            <div><span>Savdo (tushum)</span><b className="num">{som(selectedDay.paid)}</b></div>
            <div>
              <span>Cheklar</span>
              <b className="num">
                {num(selectedDay.count)} ta
                {selectedDay.coffees != null && <small className="muted"> · {num(selectedDay.coffees)} kofe</small>}
                {selectedDay.freeGiven > 0 && <small className="muted"> · {num(selectedDay.freeGiven)} bepul</small>}
              </b>
            </div>
            <div><span>Xarajat</span><b className="num">{som(selectedDay.expenses)}</b></div>
            <div><span>Sof (savdo − xarajat)</span><b className="num">{som(selectedDay.paid - selectedDay.expenses)}</b></div>
          </div>

          {selectedDay.shifts.length > 0 ? (
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Smena</th>
                    <th>Kofexona</th>
                    <th>Vaqt</th>
                    <th>Kassir</th>
                    <th className="r">Cheklar</th>
                    <th className="r">Tushum</th>
                    <th className="r">Xarajat</th>
                    <th className="r">Farq</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedDay.shifts.map((s) => {
                    const diff = s.totals?.difference
                    return (
                      <tr key={s.id}>
                        <td className="primary" data-label="Smena">№{s.shift_no} {s.is_open ? <span className="tag on">ochiq</span> : null}</td>
                        <td data-label="Kofexona"><span className="row" style={{ gap: 6 }}><LuStore size={14} />{s.cafe_name}</span></td>
                        <td data-label="Vaqt">{hm(s.opened_at)} – {s.closed_at ? hm(s.closed_at) : 'hozir'}<span className="sub">{dur(s.opened_at, s.closed_at)}</span></td>
                        <td data-label="Kassir">{s.opened_by_name}{s.closed_by_name && s.closed_by_name !== s.opened_by_name && <span className="sub">yopgan: {s.closed_by_name}</span>}</td>
                        <td data-label="Cheklar" className="r num">{num(s.count)}</td>
                        <td data-label="Tushum" className="r num"><b>{num(s.paid)}</b></td>
                        <td data-label="Xarajat" className="r num">{s.expenses ? `−${num(s.expenses)}` : '0'}</td>
                        <td data-label="Farq" className="r num">
                          {diff == null ? '—' : diff === 0 ? <span className="tag on">to‘g‘ri</span> : <span className={`tag ${diff < 0 ? 'off' : 'amber'}`}>{diff > 0 ? '+' : ''}{num(diff)}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small" style={{ marginTop: 10 }}>
              {selectedDay.paid > 0
                ? 'Bu kunda yangi smena ochilmagan (savdo oldingi kundan davom etgan smenada qayd etilgan).'
                : 'Bu kunda savdo va smena bo‘lmagan.'}
            </p>
          )}
        </div>
      ) : (
        <div className="cal-detail-hint muted small">
          Kunlik batafsil ma’lumot va smenalarni ko‘rish uchun kalendardan kerakli kunni tanlang.
        </div>
      )}
    </section>
  )
}
