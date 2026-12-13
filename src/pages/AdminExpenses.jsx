import { useEffect, useMemo, useState } from 'react'
import {
  LuAlertCircle, LuArrowDown, LuArrowUp, LuBan, LuDownload, LuEye, LuEyeOff, LuFolderPlus,
  LuPencil, LuReceipt, LuStore, LuTrash2, LuTrendingDown, LuTrendingUp, LuWallet,
} from 'react-icons/lu'
import { supabase } from '../lib/supabase'
import { rpc, useRpc } from '../lib/useRpc'
import { dateTime, num, som } from '../lib/format'
import Stat from '../components/Stat'
import Modal from '../components/Modal'
import ReasonModal from '../components/ReasonModal'
import { PageHead, Period, useCafes } from './AdminPanel'
import { fetchDays, inPeriod, isRange, rangeText } from '../lib/period'

const PAID = new Set(['confirmed', 'sold'])

// Oraliq tanlanganda: server bergan ro'yxatni kunlar bo'yicha filtrlab, jamilarni qayta hisoblaymiz
function summarizeRange(items, revenue) {
  const active = items.filter((x) => x.status === 'active')
  const group = (key, make) => {
    const m = new Map()
    for (const x of active) {
      const k = key(x)
      const g = m.get(k) || make(x)
      g.cnt += 1
      g.total += Number(x.amount) || 0
      m.set(k, g)
    }
    return [...m.values()].sort((a, b) => b.total - a.total)
  }
  return {
    items,
    total: active.reduce((a, x) => a + (Number(x.amount) || 0), 0),
    count: active.length,
    revenue,
    by_category: group((x) => x.category, (x) => ({ category: x.category, cnt: 0, total: 0 })),
    by_cafe: group((x) => x.cafe_name, (x) => ({ id: x.cafe_name, name: x.cafe_name, cnt: 0, total: 0 })),
  }
}

// Oraliq uchun tushum: kofexona tanlanmagan bo'lsa Hisobotdagi kunlik tushumdan,
// tanlangan bo'lsa shu kofexona cheklaridan (to'langan summa) hisoblanadi
function useRangeRevenue(period, cafe) {
  const [rev, setRev] = useState(null)
  useEffect(() => {
    if (!isRange(period)) return
    let off = false
    setRev(null)
    ;(async () => {
      try {
        let total = 0
        if (!cafe) {
          const st = await rpc('admin_stats', { p_days: fetchDays(period) })
          for (const d of st?.daily || []) if (inPeriod(period, d.day)) total += Number(d.paid) || 0
        } else {
          const tx = await rpc('admin_transactions', { p_days: fetchDays(period), p_cafe: cafe, p_type: null, p_status: null, p_search: null, p_limit: 5000 })
          for (const r of tx || []) {
            if (r.type === 'adjust' || !PAID.has(r.status) || !inPeriod(period, r.confirmed_at || r.created_at)) continue
            total += (Number(r.amount) || 0) - (Number(r.discount) || 0) - (Number(r.balance_used) || 0)
          }
        }
        if (!off) setRev(total)
      } catch { if (!off) setRev(NaN) }
    })()
    return () => { off = true }
  }, [period, cafe])
  return rev
}

const DEFAULT_CATS = ['Mahsulot', 'Kofe donasi', 'Sut', 'Kommunal', 'Ijara', 'Ish haqi', 'Tozalash', 'Ta’mirlash', 'Transport', 'Boshqa']

// Admin: kassalar kiritgan barcha xarajatlar va xarajat kategoriyalari
export default function AdminExpenses() {
  const [days, setDays] = useState(1)
  const [cafe, setCafe] = useState('')
  const [cancel, setCancel] = useState(null)
  const [editExpense, setEditExpense] = useState(null)
  const [cats, setCats] = useState([])
  const [editCat, setEditCat] = useState(null)
  const [catError, setCatError] = useState('')
  const [cafes] = useCafes()
  const { data: raw, error, loading, reload } = useRpc('admin_expenses', { p_days: fetchDays(days), p_cafe: cafe || null }, [days, cafe])
  const rangeRevenue = useRangeRevenue(days, cafe)
  const data = useMemo(
    () => (raw && isRange(days) ? summarizeRange((raw.items || []).filter((x) => inPeriod(days, x.created_at)), rangeRevenue) : raw),
    [raw, days, rangeRevenue],
  )
  const revReady = data && data.revenue != null && !Number.isNaN(data.revenue)
  const v = (x, f = som) => (data && x != null && !Number.isNaN(x) ? f(x) : data && Number.isNaN(x) ? '—' : '…')
  const net = revReady ? data.revenue - data.total : 0
  const maxCat = data?.by_category?.[0]?.total || 1
  const label = isRange(days) ? rangeText(days) : days === 1 ? 'Bugungi' : `${days} kunlik`

  const loadCats = () =>
    supabase
      .from('expense_categories')
      .select('*')
      .order('sort')
      .order('name')
      .then(({ data: rows, error: err }) => {
        if (err) {
          setCats(DEFAULT_CATS.map((name, i) => ({ id: name, name, sort: i + 1, is_active: true, virtual: true })))
        } else {
          setCats(rows || [])
          setCatError('')
        }
      })

  useEffect(() => { loadCats() }, [])

  // Oxirgi 90 kunda xarajatlarda ishlatilgan, lekin kategoriyalar ro'yxatida yo'q turlar.
  // Ular ro'yxatda bo'lmasa kassa ularni ko'rsatmasligi mumkin — kassir "Boshqa"ni tanlab qo'yadi.
  const [usedCats, setUsedCats] = useState([])
  useEffect(() => {
    rpc('admin_expenses', { p_days: 90, p_cafe: null })
      .then((d) => setUsedCats([...new Set((d?.items || []).map((x) => x.category).filter(Boolean))]))
      .catch(() => setUsedCats([]))
  }, [])
  const missingCats = cats.some((c) => c.virtual)
    ? []
    : usedCats.filter((u) => !cats.some((c) => c.name.trim().toLowerCase() === u.trim().toLowerCase()))
  const addMissing = async (name) => {
    setCatError('')
    try { await rpc('admin_upsert_expense_category', { p_id: null, p_name: name, p_sort: null, p_active: true }); loadCats() }
    catch (e) { setCatError(e.message) }
  }

  const moveCat = async (i, d) => {
    const arr = [...cats]
    const j = i + d
    if (j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    setCats(arr)
    setCatError('')
    try { await rpc('admin_sort_expense_categories', { p_ids: arr.map((c) => c.id) }) }
    catch (e) { setCatError(e.message); loadCats() }
  }

  const toggleCat = async (c) => {
    setCatError('')
    try {
      await rpc('admin_upsert_expense_category', { p_id: c.id, p_name: c.name, p_sort: c.sort, p_active: !c.is_active })
      loadCats()
    } catch (e) { setCatError(e.message) }
  }

  const removeCat = async (c) => {
    if (!window.confirm(`“${c.name}” xarajat kategoriyasi o‘chirilsinmi?`)) return
    setCatError('')
    try { await rpc('admin_delete_expense_category', { p_id: c.id }); loadCats() }
    catch (e) { setCatError(e.message) }
  }

  const doCancel = async (note) => {
    await rpc('admin_cancel_expense', { p_id: cancel.id, p_note: note })
    setCancel(null); reload()
  }

  const exportCsv = () => {
    const rows = [['Sana', 'Kofexona', 'Kassir', 'Turi', 'Summa', 'Izoh', 'Holat', 'Bekor sababi']]
    for (const x of data?.items || []) rows.push([x.created_at, x.cafe_name, x.cashier_name, x.category, x.amount, x.note, x.status === 'active' ? 'Faol' : 'Bekor', x.cancel_note])
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `coffeegram-xarajatlar-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="page">
      <PageHead title="Xarajatlar" icon={LuWallet} sub="Kassalar kiritgan kunlik xarajatlar — har biri izoh bilan">
        <button className="btn btn-primary btn-sm" onClick={() => setEditCat({ name: '', is_active: true })}><LuFolderPlus size={15} /> Kategoriya</button>
        <button className="btn btn-outline btn-sm" onClick={exportCsv} disabled={!data?.items?.length}><LuDownload size={15} /> Excel (CSV)</button>
      </PageHead>

      <div className="filters">
        <Period value={days} onChange={setDays} />
        <select className="select" value={cafe} onChange={(e) => setCafe(e.target.value)}>
          <option value="">Barcha kofexonalar</option>
          {cafes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {error && <div className="alert err"><LuAlertCircle size={18} />{error}</div>}

      <div className="stats">
        <Stat icon={LuWallet} label={`${label} xarajat`} value={v(data?.total)} dark hint={data ? `${data.count} ta yozuv` : ''} />
        <Stat icon={LuTrendingUp} label={`${label} tushum`} value={v(data?.revenue)} />
        <Stat icon={LuTrendingDown} label="Sof (tushum − xarajat)" value={revReady ? <span className={net >= 0 ? 'pos' : 'neg'}>{som(net)}</span> : data && Number.isNaN(data.revenue) ? '—' : '…'} wide />
      </div>

      <div className="live-grid">
        <section className="panel">
          <div className="panel-head"><h3><LuReceipt size={18} /> Xarajatlar ro‘yxati</h3><span className="muted small">{data?.items?.length ?? 0} ta</span></div>
          <div className="panel-body">
            {loading && !data && <div className="skeleton"><div /><div /></div>}
            {data && data.items.length === 0 && <div className="empty" style={{ marginTop: 8 }}><LuWallet size={32} />Bu davrda xarajat kiritilmagan</div>}
            <ul className="feed">
              {(data?.items || []).map((x) => (
                <li key={x.id} style={x.status === 'cancelled' ? { opacity: 0.55 } : null}>
                  <span className="feed-ico coffee"><LuWallet size={17} /></span>
                  <div className="feed-main">
                    <p><b>{x.category}</b> — {x.note}</p>
                    <small>
                      <span>{dateTime(x.created_at)}</span>
                      <span>· {x.cafe_name}</span>
                      <span>· {x.cashier_name || x.cashier_email}</span>
                      {x.status === 'cancelled' && <span style={{ color: 'var(--red)' }}>· bekor qilindi ({x.cancelled_by_name}): {x.cancel_note}</span>}
                    </small>
                  </div>
                  <div className="list-end">
                    <span className="feed-amt num" style={x.status === 'cancelled' ? { textDecoration: 'line-through' } : null}>−{num(x.amount)}</span>
                    {x.status === 'active' && (
                      <div className="row" style={{ gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEditExpense(x)} title="Turini o‘zgartirish"><LuPencil size={14} /> Turi</button>
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => setCancel(x)}><LuBan size={14} /> Bekor</button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
            <div className="panel-head">
              <h3><LuFolderPlus size={18} /> Xarajat kategoriyalari</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setEditCat({ name: '', is_active: true })}><LuFolderPlus size={14} /> Qo‘shish</button>
            </div>
            <div className="panel-body">
              {catError && <div className="alert err" style={{ marginBottom: 8 }}><LuAlertCircle size={18} />{catError}</div>}
              {cats.length === 0 && <p className="muted small" style={{ padding: '8px 0' }}>Kategoriya yo‘q — “Qo‘shish” tugmasi bilan kiriting</p>}
              <ul className="mini-list">
                {cats.map((c, i) => (
                  <li key={c.id} style={c.is_active ? null : { opacity: 0.55 }}>
                    <div className="row" style={{ gap: 2 }}>
                      <button className="icon-btn sm" onClick={() => moveCat(i, -1)} disabled={i === 0 || c.virtual} aria-label="Yuqoriga"><LuArrowUp size={15} /></button>
                      <button className="icon-btn sm" onClick={() => moveCat(i, 1)} disabled={i === cats.length - 1 || c.virtual} aria-label="Pastga"><LuArrowDown size={15} /></button>
                    </div>
                    <div className="grow">
                      <b>{c.name} {!c.is_active && <span className="tag off">kassada ko‘rinmaydi</span>}</b>
                    </div>
                    {!c.virtual && (
                      <div className="row" style={{ gap: 4 }}>
                        <button className="icon-btn sm" onClick={() => toggleCat(c)} title={c.is_active ? 'Kassada yashirish' : 'Kassada ko‘rsatish'} aria-label="Ko‘rinish">{c.is_active ? <LuEye size={15} /> : <LuEyeOff size={15} />}</button>
                        <button className="icon-btn sm" onClick={() => setEditCat(c)} aria-label="Tahrirlash"><LuPencil size={15} /></button>
                        <button className="icon-btn sm" onClick={() => removeCat(c)} aria-label="O‘chirish"><LuTrash2 size={15} /></button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {missingCats.length > 0 && (
                <div className="alert warn" style={{ marginBottom: 8, display: 'grid', gap: 8 }}>
                  <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}><LuAlertCircle size={18} style={{ flex: 'none' }} />
                    <span>Bu turlar xarajatlarda ishlatilgan, lekin ro‘yxatda yo‘q. Kassada doim chiqishi uchun ro‘yxatga qo‘shing:</span></span>
                  <span className="row wrap" style={{ gap: 6 }}>
                    {missingCats.map((m) => (
                      <button key={m} className="btn btn-outline btn-sm" onClick={() => addMissing(m)}><LuFolderPlus size={14} /> {m}</button>
                    ))}
                  </span>
                </div>
              )}
              {cats.some((c) => c.virtual) && (
                <div className="alert warn" style={{ marginTop: 8 }}>
                  <LuAlertCircle size={18} />Kategoriyalarni boshqarish uchun Supabase’da <code>expense_categories</code> SQL kodini ishga tushiring.
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h3><LuWallet size={18} /> Turlar bo‘yicha</h3></div>
            <div className="panel-body">
              {data && data.by_category.length === 0 && <p className="muted small" style={{ padding: '8px 0' }}>Ma’lumot yo‘q</p>}
              <ul className="mini-list">
                {(data?.by_category || []).map((c) => (
                  <li key={c.category}>
                    <div className="grow">
                      <b>{c.category} <span className="muted small">· {c.cnt} ta</span></b>
                      <span className="bar-inline" style={{ marginTop: 6 }}><i style={{ width: `${(c.total / maxCat) * 100}%` }} /></span>
                    </div>
                    <span className="num"><b>{num(c.total)}</b></span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h3><LuStore size={18} /> Kofexonalar bo‘yicha</h3></div>
            <div className="panel-body">
              <ul className="mini-list">
                {(data?.by_cafe || []).map((c) => (
                  <li key={c.id}>
                    <span className="feed-ico dark"><LuStore size={16} /></span>
                    <div className="grow"><b>{c.name}</b><small>{c.cnt} ta yozuv</small></div>
                    <span className="num"><b>{num(c.total)}</b></span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>

      {cancel && (
        <ReasonModal
          title="Xarajatni bekor qilish"
          text={`${cancel.category} — ${som(cancel.amount)} · ${cancel.note}`}
          label="Bekor qilish sababi (majburiy)"
          placeholder="Masalan: ikki marta kiritilgan"
          confirmText="Bekor qilish"
          danger
          onConfirm={doCancel}
          onClose={() => setCancel(null)}
        />
      )}

      {editCat && (
        <ExpenseCategoryModal
          c={editCat}
          onClose={() => setEditCat(null)}
          onDone={() => { setEditCat(null); loadCats(); reload() }}
        />
      )}

      {editExpense && (
        <EditExpenseCategoryModal
          expense={editExpense}
          cats={cats}
          onClose={() => setEditExpense(null)}
          onDone={() => { setEditExpense(null); reload() }}
        />
      )}
    </div>
  )
}

function ExpenseCategoryModal({ c, onClose, onDone }) {
  const [name, setName] = useState(c.name || '')
  const [active, setActive] = useState(c.is_active !== false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await rpc('admin_upsert_expense_category', {
        p_id: c.virtual ? null : (c.id || null),
        p_name: name,
        p_sort: c.sort ?? null,
        p_active: active,
      })
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={c.id && !c.virtual ? 'Kategoriyani tahrirlash' : 'Yangi xarajat kategoriyasi'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nomi</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Ish haqi" autoFocus required />
        </label>
        {c.id && !c.virtual && <p className="muted small">Nomi o‘zgarsa, shu kategoriyadagi avvalgi xarajatlar ham yangi nomga o‘tadi.</p>}
        <label className="check">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Kassada ko‘rinadi
        </label>
        {error && <div className="alert err"><LuAlertCircle size={18} />{error}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
      </form>
    </Modal>
  )
}

function EditExpenseCategoryModal({ expense, cats, onClose, onDone }) {
  const options = [...new Set([...cats.map((c) => c.name), expense.category].filter(Boolean))]
  const [category, setCategory] = useState(expense.category || options[0] || 'Boshqa')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await rpc('admin_update_expense_category', { p_id: expense.id, p_category: category })
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Xarajat turini o‘zgartirish" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted small">
          <b>{som(expense.amount)}</b> · {expense.note}
        </p>
        <label className="field">
          <span>Yangi turi</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        {error && <div className="alert err"><LuAlertCircle size={18} />{error}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
      </form>
    </Modal>
  )
}
