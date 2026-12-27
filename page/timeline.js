(() => {
  const QE = (window.QE = window.QE || {})

  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
  const TYPES = { reset: true, expire: true, until: true }
  const UNIT_NAMES = {
    credit: "积分",
    credits: "积分",
    token: "Token",
    tokens: "Token",
    usd: "美元",
    cny: "元",
  }
  // "2026-12-22" 这类纯日期没有时刻，按本地零点解析，避免被当成 UTC 跨天。
  const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

  const tr = (text, params) => {
    try {
      if (QE.i18n && typeof QE.i18n.t === "function") return QE.i18n.t(text, params)
    } catch {
      // i18n 失败时退回原文与占位符替换
    }
    if (params === null || params === undefined) return text
    return String(text).replace(/\{(\w+)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match)
  }

  const langEn = () => {
    try {
      return !!(QE.i18n && typeof QE.i18n.lang === "function" && QE.i18n.lang() === "en")
    } catch {
      return false
    }
  }
  const locale = () => (langEn() ? "en-US" : "zh-CN")

  const pad2 = (n) => String(n).padStart(2, "0")

  const toTime = (value) => {
    if (value instanceof Date) return value.getTime()
    if (typeof value === "number") return value
    if (typeof value !== "string") return NaN
    const text = value.trim()
    if (!text) return NaN
    const m = DATE_ONLY.exec(text)
    if (m) {
      const y = Number(m[1])
      const mo = Number(m[2])
      const d = Number(m[3])
      const dt = new Date(y, mo - 1, d)
      // 2 月 30 日这类不存在的日期按无效处理
      if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) return dt.getTime()
      return NaN
    }
    return new Date(text).getTime()
  }

  const dayKey = (value) => {
    const t = toTime(value)
    if (!Number.isFinite(t)) return ""
    const d = new Date(t)
    if (Number.isNaN(d.getTime())) return ""
    return `${String(d.getFullYear()).padStart(4, "0")}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  }

  const fmtAmount = (n) => {
    if (!Number.isFinite(n)) return ""
    const rounded = Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : n
    const integer = Number.isInteger(rounded)
    try {
      return rounded.toLocaleString(locale(), {
        minimumFractionDigits: integer ? 0 : 2,
        maximumFractionDigits: integer ? 0 : 2,
      })
    } catch {
      return integer ? String(rounded) : rounded.toFixed(2)
    }
  }

  const unitLabel = (unit) => {
    const raw = String(unit ?? "").trim()
    if (!raw) return ""
    if (langEn()) return raw
    return UNIT_NAMES[raw.toLowerCase()] || raw
  }

  const amountsText = (amounts) => {
    if (!amounts || typeof amounts !== "object") return ""
    const parts = []
    for (const [unit, value] of Object.entries(amounts)) {
      if (!Number.isFinite(value) || Math.abs(value) < 1e-9) continue
      const label = unitLabel(unit)
      parts.push(`${fmtAmount(value)}${label ? ` ${label}` : ""}`)
    }
    return parts.join(" · ")
  }

  const build = (events, now = Date.now(), days = 14) => {
    const nowValue = toTime(now)
    const base = Number.isFinite(nowValue) ? nowValue : Date.now()
    const rawDays = typeof days === "number" ? days : typeof days === "string" && days.trim() ? Number(days) : NaN
    let totalDays = Number.isFinite(rawDays) ? Math.floor(rawDays) : 14
    if (totalDays < 0) totalDays = 0
    if (totalDays > 366) totalDays = 366

    const start = new Date(base)
    start.setHours(0, 0, 0, 0)

    const list = []
    const byDay = new Map()
    const amountMaps = new Map()
    for (let i = 0; i < totalDays; i += 1) {
      // 用本地年月日构造，跨夏令时也不会偏一天
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
      const key = `${String(d.getFullYear()).padStart(4, "0")}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
      const day = {
        day: key,
        label: `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`,
        weekday: WEEKDAYS[d.getDay()] || "",
        events: [],
        counts: { reset: 0, expire: 0, until: 0 },
        total: 0,
        amounts: {},
      }
      list.push(day)
      byDay.set(key, day)
      amountMaps.set(key, new Map())
    }

    const input = Array.isArray(events) ? events : []
    for (const e of input) {
      if (!e || typeof e !== "object") continue
      const at = toTime(e.at)
      if (!Number.isFinite(at) || at < base) continue
      const type = typeof e.type === "string" ? e.type : ""
      if (!Object.prototype.hasOwnProperty.call(TYPES, type)) continue
      const key = dayKey(e.at)
      const day = byDay.get(key)
      if (!day) continue
      day.events.push(e)
      day.counts[type] += 1
      day.total += 1
      if (type === "expire" && typeof e.amount === "number" && Number.isFinite(e.amount)) {
        const unit = String(e.unit ?? "")
        const sums = amountMaps.get(key)
        sums.set(unit, (sums.get(unit) || 0) + e.amount)
      }
    }

    for (const day of list) {
      if (day.events.length > 1) day.events.sort((x, y) => toTime(x.at) - toTime(y.at))
      const sums = amountMaps.get(day.day)
      // 用 fromEntries 生成普通对象，unit 为 __proto__ 之类也不会污染原型
      if (sums && sums.size) day.amounts = Object.fromEntries(sums)
    }
    return list
  }

  // 柱高按占当天最大事件数的比例计算，由容器高度决定实际像素，卡片等高时也能铺满。
  const barPercent = (total, max) => {
    if (!(total > 0) || !(max > 0)) return 0
    return Math.round(Math.max(0, Math.min(100, (total / max) * 100)) * 100) / 100
  }

  const segHTML = (cls, value, total) => {
    if (!(value > 0) || !(total > 0)) return ""
    const pct = Math.max(0, Math.min(100, (value / total) * 100))
    return `<span class="tl-seg ${cls}" style="height:${pct.toFixed(2)}%"></span>`
  }

  const render = (events, options = {}) => {
    const opts = options && typeof options === "object" ? options : {}
    const now = opts.now === undefined ? Date.now() : opts.now
    const days = opts.days === undefined ? 14 : opts.days
    const selectedDay = typeof opts.selectedDay === "string"
      ? opts.selectedDay.trim()
      : opts.selectedDay ? String(opts.selectedDay).trim() : ""

    const list = build(events, now, days)
    const dayCount = list.length
    const max = list.reduce((m, d) => Math.max(m, d.total), 0)
    const empty = max <= 0

    const buttons = list.map((day) => {
      const active = !!selectedDay && day.day === selectedDay
      const pct = barPercent(day.total, max)
      const segs = [
        segHTML("reset", day.counts.reset, day.total),
        segHTML("expire", day.counts.expire, day.total),
        segHTML("until", day.counts.until, day.total),
      ].join("")
      const amounts = amountsText(day.amounts)
      const weekday = tr(day.weekday)
      const counts = {
        date: day.day,
        weekday,
        reset: day.counts.reset,
        expire: day.counts.expire,
        until: day.counts.until,
        amounts,
      }
      const title = amounts
        ? tr("{date} {weekday}：重置 {reset} 次，作废 {expire} 次，套餐到期 {until} 次；作废 {amounts}", counts)
        : tr("{date} {weekday}：重置 {reset} 次，作废 {expire} 次，套餐到期 {until} 次", counts)
      return `<button type="button" class="tl-day${active ? " active" : ""}" data-day="${esc(day.day)}" aria-pressed="${active ? "true" : "false"}" title="${esc(title)}">
        <span class="tl-weekday">${esc(weekday)}</span>
        <span class="tl-date">${esc(day.label)}</span>
        <span class="tl-bar-wrap" aria-hidden="true"><span class="tl-bar" style="height:${pct.toFixed(2)}%">${segs}</span></span>
        <span class="tl-count">${day.total}</span>
        ${amounts ? `<span class="tl-amounts">${esc(amounts)}</span>` : ""}
      </button>`
    }).join("")

    const heading = tr("未来 {n} 天到期时间线", { n: dayCount })
    const clear = selectedDay
      ? `<button class="link" type="button" data-action="clear-timeline-day">${esc(tr("清除日期筛选"))}</button>`
      : ""
    const emptyHTML = empty
      ? `<p class="muted timeline-empty">${esc(tr("未来 {n} 天没有到期事件。", { n: dayCount }))}</p>`
      : ""

    return `<section class="timeline">
    <header class="timeline-head">
      <h2>${heading}</h2>
      ${clear}
    </header>
    ${emptyHTML}
    <div class="timeline-days" role="group" aria-label="${esc(heading)}">
      ${buttons}
    </div>
  </section>`
  }

  const matchesAccount = (account, day, events) => {
    if (!day) return true
    const key = typeof day === "string" ? day.trim() : String(day).trim()
    if (!key) return true
    if (account === null || account === undefined) return false
    if (!Array.isArray(events)) return false
    for (const e of events) {
      if (!e || typeof e !== "object") continue
      if (e.account !== account) continue
      if (dayKey(e.at) === key) return true
    }
    return false
  }

  QE.timeline = { dayKey, build, render, matchesAccount }
})()
