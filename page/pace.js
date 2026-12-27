(() => {
  const QE = (window.QE = window.QE || {})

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

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n))

  // 已用百分比：优先用插件算好的 used，没有时退回 amount / limit
  function usedPercentOf(w) {
    if (Number.isFinite(w.used)) return w.used
    if (Number.isFinite(w.amount) && Number.isFinite(w.limit) && w.limit > 0) return (w.amount / w.limit) * 100
    return null
  }

  const timeOf = (value) => {
    if (typeof value === "number") return value
    if (typeof value === "string" && value) return new Date(value).getTime()
    return NaN
  }

  // 把用量进度和窗口内的时间进度对比：快 15% 以上算偏快，慢 15% 以上算偏慢
  function info(w, now = Date.now()) {
    const unavailable = { available: false, timePct: null, diff: null, status: "", text: "" }
    if (!w || typeof w !== "object") return unavailable
    const at = Number.isFinite(now) ? now : Date.now()
    const used = usedPercentOf(w)
    if (!Number.isFinite(used)) return unavailable
    const resets = timeOf(w.resetsAt)
    const span = w.span
    if (!Number.isFinite(resets) || resets <= at) return unavailable
    if (!Number.isFinite(span) || span <= 0) return unavailable

    // 窗口从 resetsAt - span 开始到 resetsAt 结束，线性换算时间进度
    const spanMs = span * 1000
    const timePct = clamp(((at - (resets - spanMs)) / spanMs) * 100, 0, 100)
    const diff = used - timePct
    const status = diff >= 15 ? "fast" : diff <= -15 ? "slow" : "even"
    const text = status === "fast"
      ? tr("消耗偏快（比时间进度快 {n}%）", { n: Math.round(diff) })
      : status === "slow"
        ? tr("消耗偏慢（比时间进度慢 {n}%）", { n: Math.round(Math.abs(diff)) })
        : tr("与时间进度相当")
    return { available: true, timePct, diff, status, text }
  }

  const fmtPct = (n) => String(Math.round(n * 100) / 100)

  function marksHTML(w, now = Date.now()) {
    if (!w || typeof w !== "object") return ""
    const out = []
    const pace = info(w, now)
    if (pace.available) {
      const pct = fmtPct(pace.timePct)
      const title = tr("时间进度 {n}%", { n: Math.round(pace.timePct) })
      out.push(`<span class="meter-mark time-mark" style="left:${pct}%" title="${esc(title)}"></span>`)
    }
    if (Number.isFinite(w.marker) && w.marker >= 0 && w.marker <= 100) {
      const pct = fmtPct(w.marker)
      const title = tr("厂商刻度 {n}%", { n: pct })
      out.push(`<span class="meter-mark vendor-mark" style="left:${pct}%" title="${esc(title)}"></span>`)
    }
    return out.join("")
  }

  function render(w, now = Date.now()) {
    if (!w || typeof w !== "object") return ""
    const out = []
    const pace = info(w, now)
    if (pace.available) {
      out.push(`<span class="pace-note pace-${pace.status}">${esc(pace.text)}</span>`)
    }
    if (w.free === true) out.push(`<span class="free-badge">${esc(tr("免费额度"))}</span>`)
    return out.join("")
  }

  QE.pace = { info, marksHTML, render }
})()
