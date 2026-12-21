(() => {
  const QE = (window.QE = window.QE || {})

  const UNIT_NAMES = {
    credit: "积分",
    credits: "积分",
    token: "Token",
    tokens: "Token",
    usd: "美元",
    cny: "元",
  }

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

  const finite = (v) => typeof v === "number" && Number.isFinite(v)

  const count = (n) => {
    if (!finite(n)) return ""
    return Number.isInteger(n) ? String(n) : n.toFixed(2)
  }

  const unitLabel = (unit) => {
    if (typeof unit !== "string" && typeof unit !== "number") return ""
    const raw = String(unit).trim()
    if (!raw) return ""
    return UNIT_NAMES[raw.toLowerCase()] || raw
  }

  // 兼容 ISO 字符串、毫秒时间戳和 Date；其他类型一律当作无效时间
  const toMs = (value) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN
    if (typeof value !== "string" && !(value instanceof Date)) return NaN
    const t = new Date(value).getTime()
    return Number.isFinite(t) ? t : NaN
  }

  // 小于 1 小时说分钟，两天内说小时，再长说天；不足 1 分钟也显示 1 分钟
  const fmtHours = (h) => {
    if (!finite(h)) return ""
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} 分钟`
    if (h < 48) return `${h.toFixed(1)} 小时`
    return `${Math.round(h / 24)} 天`
  }

  function sparkline(trend) {
    if (!trend || typeof trend !== "object") return ""
    const points = Array.isArray(trend.points) ? trend.points : []
    // 只保留成对的有限数字，单点或坏点退化时不影响其余读数
    const valid = points.filter((p) => Array.isArray(p) && p.length >= 2 && finite(p[0]) && finite(p[1]))
    if (!valid.length) return ""

    const values = valid.map((p) => p[1])
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min
    const hasSpan = Number.isFinite(span) && span > 0

    const line = valid.length === 1
      ? "0.00,9.00 64.00,9.00"
      : valid.map((p, i) => {
        const x = (i / (valid.length - 1)) * 64
        let y = 9
        if (hasSpan) {
          const ratio = (p[1] - min) / span
          if (Number.isFinite(ratio)) y = 16 - Math.min(1, Math.max(0, ratio)) * 14
        }
        return `${x.toFixed(2)},${y.toFixed(2)}`
      }).join(" ")

    const declining = trend.metric === "balance" || trend.metric === "runsOut" ? " declining" : ""
    return `<svg class="spark${declining}" viewBox="0 0 64 18" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}"/></svg>`
  }

  function forecast(w, now = Date.now()) {
    const result = {
      metric: null,
      rate: null,
      burnPerHour: null,
      usedPercent: null,
      hoursToEmpty: null,
      hoursToExpiry: null,
      hoursToReset: null,
      remainingPct: null,
      waste: null,
      unit: "",
      notes: [],
      warn: false,
    }
    if (!w || typeof w !== "object") return result

    const at = finite(now) ? now : Date.now()
    const trend = w.trend && typeof w.trend === "object" ? w.trend : null
    const unit = unitLabel(w.unit)
    result.unit = unit

    // 已用百分比：优先直接读 used，缺失时退回 amount/limit
    let usedPercent = finite(w.used) ? w.used : null
    if (usedPercent === null && finite(w.amount) && finite(w.limit) && w.limit > 0) {
      usedPercent = (w.amount / w.limit) * 100
    }
    result.usedPercent = usedPercent

    // 指标优先级：趋势里报告的指标 → used → balance → 有效的 runsOut
    let metric = null
    const trendMetric = trend && typeof trend.metric === "string" ? trend.metric : ""
    if (trendMetric === "used" || trendMetric === "balance" || trendMetric === "runsOut") metric = trendMetric
    else if (usedPercent !== null) metric = "used"
    else if (finite(w.balance)) metric = "balance"
    else if (finite(w.runsOut) && Number.isFinite(toMs(w.runsOutAt))) metric = "runsOut"
    result.metric = metric

    const rate = trend && finite(trend.rate) ? trend.rate : null
    result.rate = rate

    // 消耗速率统一取正数：used 的速率本身为正，balance/runsOut 的速率本身为负
    let burn = null
    if (metric === "used") burn = rate !== null && rate > 0 ? rate : null
    else if (metric === "balance" || metric === "runsOut") burn = rate !== null && -rate > 0 ? -rate : null
    result.burnPerHour = burn

    const runsOutAt = toMs(w.runsOutAt)
    const resetsAt = toMs(w.resetsAt)
    const hoursToExpiry = Number.isFinite(runsOutAt) ? (runsOutAt - at) / 3_600_000 : null
    const hoursToReset = Number.isFinite(resetsAt) ? (resetsAt - at) / 3_600_000 : null
    result.hoursToExpiry = hoursToExpiry
    result.hoursToReset = hoursToReset

    const amountText = (value) => {
      const n = count(value)
      return unit ? `${n} ${unit}` : n
    }

    if (metric === "used" && usedPercent !== null) {
      let remainingPct = Math.max(0, 100 - usedPercent)
      let hoursToEmpty = null
      if (burn !== null && burn > 0) hoursToEmpty = remainingPct / burn
      result.remainingPct = remainingPct
      result.hoursToEmpty = hoursToEmpty

      if (Number.isFinite(hoursToEmpty) && hoursToEmpty <= 720) {
        result.notes.push(`约 ${fmtHours(hoursToEmpty)}后耗尽`)
      }

      // 到期时还没用完的百分比，按当前速度线性外推成预计作废数量
      if (Number.isFinite(hoursToExpiry) && hoursToExpiry > 0 && burn !== null && burn > 0) {
        const projected = usedPercent + burn * hoursToExpiry
        if (projected < 100) {
          remainingPct = 100 - projected
          result.remainingPct = remainingPct
          let waste = null
          if (finite(w.limit) && w.limit > 0) {
            waste = (w.limit * remainingPct) / 100
          } else if (finite(w.runsOut) && w.runsOut > 0 && 100 - usedPercent > 0) {
            // 没有总量时，用剩余额度按当前剩余比例反推并封顶到 runsOut
            waste = Math.min(w.runsOut, (w.runsOut * remainingPct) / (100 - usedPercent))
          }
          if (finite(waste)) result.waste = waste
          if (finite(waste) && waste >= 0.5) {
            const pct = remainingPct >= 1 ? Math.round(remainingPct) : Number(remainingPct.toFixed(1))
            result.notes.push(`到期时预计剩 ${pct}%（约 ${amountText(waste)}）`)
            result.warn = true
          }
        }
      }

      if (Number.isFinite(hoursToReset) && hoursToReset > 0 &&
          Number.isFinite(hoursToEmpty) && hoursToEmpty < hoursToReset) {
        result.notes.push("重置前可能用完")
        result.warn = true
      }
    } else if (metric === "balance") {
      if (burn !== null && burn > 0 && finite(w.balance) && w.balance > 0) {
        const hoursToEmpty = w.balance / burn
        result.hoursToEmpty = hoursToEmpty
        result.notes.push(`按当前速度约 ${fmtHours(hoursToEmpty)}后用完`)
      }
    } else if (metric === "runsOut") {
      const runsOut = finite(w.runsOut) ? w.runsOut : null
      if (burn !== null && burn > 0 && runsOut !== null && runsOut > 0) {
        const hoursToEmpty = runsOut / burn
        result.hoursToEmpty = hoursToEmpty
        if (Number.isFinite(hoursToExpiry) && hoursToExpiry > 0) {
          const remainingAtExpiry = Math.max(0, runsOut - burn * hoursToExpiry)
          const waste = remainingAtExpiry >= 0.5 ? remainingAtExpiry : null
          result.waste = waste
          if (waste !== null) {
            result.notes.push(`预计作废约 ${amountText(waste)}`)
            result.warn = true
          } else {
            result.notes.push(`按当前速度约 ${fmtHours(hoursToEmpty)}后用完`)
          }
        } else {
          result.notes.push(`按当前速度约 ${fmtHours(hoursToEmpty)}后用完`)
        }
      }
    }

    return result
  }

  function render(w, now = Date.now()) {
    if (!w || typeof w !== "object") return ""
    const svg = sparkline(w.trend)
    const f = forecast(w, now)
    const notes = f.notes
    if (!svg && !notes.length) return ""
    const warn = f.warn ? " warn" : ""
    const html = notes.map((n) => `<span class="trend-note${warn}">${esc(n)}</span>`).join("")
    return `<div class="trend">${svg}${html}</div>`
  }

  QE.trend = { sparkline, forecast, render }
})()
