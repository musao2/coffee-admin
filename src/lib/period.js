// Davr: son (oxirgi N kun) yoki sana oralig'i { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }.
// Server funksiyalari faqat p_days qabul qiladi, shuning uchun oraliq tanlansa
// boshlanish kunidan bugungacha olib, keyin brauzerda oraliq bo'yicha filtrlaymiz.

export const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
export const MONTHS_GEN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']

const pad2 = (n) => String(n).padStart(2, '0')
export const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
export const todayKey = () => dayKey(new Date())
const keyToDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
export const diffDays = (a, b) => Math.round((keyToDate(b) - keyToDate(a)) / 86400000)

// ISO vaqt yoki 'YYYY-MM-DD' -> mahalliy kun kaliti
export const toDayKey = (v) => {
  if (!v) return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : dayKey(d)
}

export const isRange = (p) => !!p && typeof p === 'object'

// Oraliqdagi kunlar soni (ikkala chekka ham kiradi)
export const rangeDays = (p) => (isRange(p) ? diffDays(p.from, p.to) + 1 : p)

// Serverga yuboriladigan p_days: oraliq boshidan bugungacha (+1 kun zaxira)
export const fetchDays = (p) => (isRange(p) ? Math.max(2, diffDays(p.from, todayKey()) + 2) : p)

// Oraliq boshidan bugungacha necha kun (server agregatlari uchun, zaxirasiz)
export const sinceDays = (p) => (isRange(p) ? Math.max(1, diffDays(p.from, todayKey()) + 1) : p)

export const inPeriod = (p, v) => {
  if (!isRange(p)) return true
  const k = toDayKey(v)
  return !!k && k >= p.from && k <= p.to
}

// "10–15 dekabr", "28 noyabr – 3 dekabr", "5 dekabr 2025 – 2 yanvar 2026"
export const rangeText = (p) => {
  const [a, b] = [keyToDate(p.from), keyToDate(p.to)]
  const yr = a.getFullYear() !== b.getFullYear() || a.getFullYear() !== new Date().getFullYear()
  const fmt = (d) => `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}${yr ? ` ${d.getFullYear()}` : ''}`
  if (p.from === p.to) return fmt(a)
  if (!yr && a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MONTHS_GEN[b.getMonth()]}`
  return `${fmt(a)} – ${fmt(b)}`
}

// Sarlavhalarda ishlatiladigan qisqa matn
export const periodLabel = (p) => {
  if (isRange(p)) return `${rangeText(p)} (${rangeDays(p)} kun)`
  return p === 1 ? 'bugun' : p === 365 ? 'bir yilda' : `${p} kunda`
}
