import { useEffect, useMemo, useState } from 'react'
import { LuAlertCircle, LuBan, LuCalendar, LuChevronLeft, LuChevronRight, LuWallet } from 'react-icons/lu'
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
const formatUzDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return `${d}-${MONTHS_GEN[m - 1]} ${y}`
}

export default function ExpensesCalendar({ cafe = '', cafeName = '', refreshKey = 0, onCancel }) {
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonth = now.getMonth()
  const todayKey = toDayKey(now)

  const [cursor, setCursor] = useState({ year: curYear, month: curMonth })
  const [selectedKey, setSelectedKey] = useState(todayKey)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const isCurrentMonth = cursor.year === curYear && cursor.month === curMonth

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
        const { data, error: err } = await supabase.rpc('admin_expenses', { p_days: calDays, p_cafe: cafe || null })
        if (cancelled) return
        if (err) {
          setError(errText(err))
          setItems([])
        } else {
          setItems(data?.items || [])
        }
      } catch (e) {
        if (!cancelled) setError(errText(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [calDays, cafe, refreshKey])

  const monthPrefix = `${cursor.year}-${pad2(cursor.month + 1)}`
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate()

  const { byDay, monthTotal, monthCount, monthCancelled, topCategory, bestDay, avgDayTotal, maxDayTotal } = useMemo(() => {
    const map = new Map()
    const catTotals = new Map()
    const ensure = (k) => {
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          items: [],
          total: 0,
          count: 0,
          cancelledCount: 0,
          byCategory: new Map(),
          topItem: null,
        })
      }
      return map.get(k)
    }

    for (const x of items) {
      const k = parseDayKey(x.created_at)
      if (!k.startsWith(monthPrefix)) continue
      const entry = ensure(k)
      entry.items.push(x)
      const amt = Number(x.amount || 0)
      if (x.status === 'cancelled') {
        entry.cancelledCount += 1
      } else {
        entry.total += amt
        entry.count += 1
        const cat = x.category || 'Boshqa'
        entry.byCategory.set(cat, (entry.byCategory.get(cat) || 0) + amt)
        catTotals.set(cat, (catTotals.get(cat) || 0) + amt)
        if (!entry.topItem || amt > Number(entry.topItem.amount || 0)) entry.topItem = x
      }
    }

    let total = 0
    let count = 0
    let cancelledCount = 0
    let maxDay = null

    for (const entry of map.values()) {
      entry.items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      entry.categories = Array.from(entry.byCategory.entries()).sort((a, b) => b[1] - a[1])
      total += entry.total
      count += entry.count
      cancelledCount += entry.cancelledCount
      if (entry.total > 0 && (!maxDay || entry.total > maxDay.total)) maxDay = entry
    }

    let topCat = null
    for (const [category, catSum] of catTotals.entries()) {
      if (!topCat || catSum > topCat.total) topCat = { category, total: catSum }
    }

    const elapsedDays = isCurrentMonth ? now.getDate() : daysInMonth
    return {
      byDay: map,
      monthTotal: total,
      monthCount: count,
      monthCancelled: cancelledCount,
      topCategory: topCat,
      bestDay: maxDay,
      avgDayTotal: elapsedDays > 0 ? total / elapsedDays : 0,
      maxDayTotal: maxDay?.total || 1,
    }
  }, [items, monthPrefix, isCurrentMonth, daysInMonth, todayKey]) // eslint-disable-line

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
    ? (byDay.get(selectedKey) || { key: selectedKey, items: [], total: 0, count: 0, cancelledCount: 0, categories: [], topItem: null })
    : null

  return (
    <section className="panel cal-panel">
      <div className="panel-head cal-head">
        <div className="cal-title">
          <h3><LuCalendar size={18} /> Kunlik xarajatlar kalendari</h3>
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
          <span>Oylik xarajat</span>
          <b className="num">{loading ? '…' : som(monthTotal)}</b>
        </div>
        <div className="cal-sum-item">
          <span>Faol yozuvlar</span>
          <b className="num">{loading ? '…' : `${num(monthCount)} ta`}</b>
        </div>
        <div className="cal-sum-item">
          <span>Kunlik o‘rtacha</span>
          <b className="num">{loading ? '…' : som(avgDayTotal)}</b>
        </div>
        <div className="cal-sum-item">
          <span>Bekor qilingan</span>
          <b className="num">{loading ? '…' : `${num(monthCancelled)} ta`}</b>
        </div>
        {topCategory && (
          <div className="cal-sum-item">
            <span>Eng ko‘p tur ({topCategory.category})</span>
            <b className="num">{som(topCategory.total)}</b>
          </div>
        )}
        {bestDay && (
          <button type="button" className="cal-sum-item best" onClick={() => setSelectedKey(bestDay.key)}>
            <span>Eng ko‘p xarajat ({Number(bestDay.key.slice(8))}-{MONTHS_GEN[cursor.month]})</span>
            <b className="num">{som(bestDay.total)}</b>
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
            const total = d?.total || 0
            const count = d?.count || 0
            const cancelledCount = d?.cancelledCount || 0
            const hasActivity = total > 0 || count > 0 || cancelledCount > 0
            const isSelected = selectedKey === cell.key
            const pct = total > 0 ? Math.max(6, Math.round((total / maxDayTotal) * 100)) : 0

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
                  total > 0 && 'has-sales',
                ].filter(Boolean).join(' ')}
              >
                <div className="cal-dtop">
                  <span className="cal-dnum">{cell.dateNum}</span>
                  {cell.isToday && <span className="cal-today-pill">Bugun</span>}
                </div>
                <div className="cal-dmain">
                  {cell.isFuture ? (
                    <span className="cal-zero">—</span>
                  ) : hasActivity ? (
                    <>
                      <b className="cal-amt num">{num(total)} <small>so'm</small></b>
                      <span className="cal-meta num">
                        {count > 0 ? `${num(count)} ta yozuv` : `${num(cancelledCount)} bekor`}
                      </span>
                    </>
                  ) : (
                    <span className="cal-zero">0 so'm</span>
                  )}
                </div>
                {pct > 0 && <span className="cal-bar expense"><i style={{ width: `${pct}%` }} /></span>}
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
            </div>
            <span className="muted small">
              {selectedDay.count > 0 ? `${selectedDay.count} ta faol yozuv` : 'Faol xarajat yo‘q'}
            </span>
          </div>

          <div className="cal-detail-stats">
            <div><span>Kunlik xarajat</span><b className="num">{som(selectedDay.total)}</b></div>
            <div><span>Faol yozuvlar</span><b className="num">{num(selectedDay.count)} ta</b></div>
            <div><span>Bekor qilingan</span><b className="num">{num(selectedDay.cancelledCount)} ta</b></div>
            <div>
              <span>Eng katta xarajat</span>
              <b className="num">
                {selectedDay.topItem ? `${selectedDay.topItem.category} · ${som(selectedDay.topItem.amount)}` : '—'}
              </b>
            </div>
          </div>

          {selectedDay.categories.length > 0 && (
            <div className="cal-cats">
              {selectedDay.categories.map(([cat, sum]) => (
                <span key={cat} className="tag">{cat}: <b className="num">{som(sum)}</b></span>
              ))}
            </div>
          )}

          {selectedDay.items.length > 0 ? (
            <div className="panel" style={{ marginTop: 10 }}>
              <div className="panel-body">
                <ul className="feed">
                  {selectedDay.items.map((x) => (
                    <li key={x.id} style={x.status === 'cancelled' ? { opacity: 0.55 } : null}>
                      <span className="feed-ico coffee"><LuWallet size={17} /></span>
                      <div className="feed-main">
                        <p><b>{x.category}</b> — {x.note}</p>
                        <small>
                          <span>{hm(x.created_at)}</span>
                          <span>· {x.cafe_name}</span>
                          <span>· {x.cashier_name || x.cashier_email}</span>
                          {x.status === 'cancelled' && <span style={{ color: 'var(--red)' }}>· bekor qilindi ({x.cancelled_by_name}): {x.cancel_note}</span>}
                        </small>
                      </div>
                      <div className="list-end">
                        <span className="feed-amt num" style={x.status === 'cancelled' ? { textDecoration: 'line-through' } : null}>−{num(x.amount)}</span>
                        {x.status === 'active' && onCancel && (
                          <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => onCancel(x)}><LuBan size={14} /> Bekor</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="muted small" style={{ marginTop: 10 }}>
              Bu kunda xarajat kiritilmagan.
            </p>
          )}
        </div>
      ) : (
        <div className="cal-detail-hint muted small">
          Kunlik batafsil ma’lumot va xarajatlarni ko‘rish uchun kalendardan kerakli kunni tanlang.
        </div>
      )}
    </section>
  )
}
