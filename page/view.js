(() => {
  const QE = (window.QE = window.QE || {})
  const DAY_MS = 86_400_000
  // 与主页面一致：只展示 3 天内到期的积分，边界留 2 小时避免秒级时间戳漏项。
  const EXPIRY_WINDOW_MS = 3 * DAY_MS + 2 * 3_600_000

  // 与 app.js 保持一致，作为宿主没给 providerName 时的中文兜底
  const PROVIDER_NAMES = {
    "raccoon": "商汤小浣熊",
    "trae-cn": "Trae CN",
    "trae-global": "Trae Global",
    "workbuddy": "WorkBuddy",
    "workbuddy-ai": "WorkBuddy AI",
    "sensenova-token-plan": "商汤日日新",
    "intern-inkstone": "书生·端砚",
  }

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

  // 所有来自数据的读数都按不可信处理：只认有限数字和字符串/日期
  const finite = (v) => typeof v === "number" && Number.isFinite(v)
  const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v)

  const scalar = (v) => {
    if (typeof v === "string") return v
    if (typeof v === "number" && Number.isFinite(v)) return String(v)
    return ""
  }

  const accountName = (a) => {
    if (!isRecord(a)) return "账号"
    return scalar(a.alias) || scalar(a.user) || scalar(a.name) || scalar(a.provider) || "账号"
  }

  const providerName = (a) => {
    if (!isRecord(a)) return ""
    const id = scalar(a.provider)
    return scalar(a.providerName) || scalar(a.name) || (id && PROVIDER_NAMES[id]) || id
  }

  // 与设置/其他模块共用同一个账号 key；孤立代理字符会让 encodeURIComponent 抛错，降级为空串
  const encodePart = (x) => {
    try {
      return encodeURIComponent(String(x ?? ""))
    } catch {
      return ""
    }
  }

  const accountKey = (a) => {
    const src = isRecord(a) ? a : {}
    return [src.provider, src.user, src.alias, src.name, src.from].map(encodePart).join("|")
  }

  // 兼容 ISO 字符串、毫秒时间戳和 Date；其他类型一律视为无效时间
  const toMs = (value) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN
    if (typeof value !== "string" && !(value instanceof Date)) return NaN
    const t = new Date(value).getTime()
    return Number.isFinite(t) ? t : NaN
  }

  const windowsOf = (a) =>
    isRecord(a) && Array.isArray(a.windows) ? a.windows.filter(isRecord) : []

  const unitLabel = (unit) => {
    const raw = scalar(unit).trim()
    if (!raw) return ""
    if (langEn()) return raw
    return UNIT_NAMES[raw.toLowerCase()] || raw
  }

  const compareText = (x, y) => x.localeCompare(y, "zh-CN")
  const ascending = (x, y) => (x === y ? 0 : x < y ? -1 : 1)

  // used 百分比：优先 used，缺失时退回 amount/limit（仅当 limit > 0）
  const usedPercentOf = (w) => {
    if (finite(w.used)) return w.used
    if (finite(w.amount) && finite(w.limit) && w.limit > 0) return (w.amount / w.limit) * 100
    return null
  }

  const maxUsedOf = (a) => {
    let max = -1
    for (const w of windowsOf(a)) {
      // 钱包余额窗口和无限额度窗口没有“已用百分比”，不参与排序
      const wallet = w.balance !== null && w.balance !== undefined && !w.amount && !w.limit
      if (w.unlimited || wallet) continue
      const pct = usedPercentOf(w)
      if (pct !== null && Number.isFinite(pct)) max = Math.max(max, pct)
    }
    return max
  }

  // 与主页面 expiryGroupsOf 一致：有批次窗口时只取批次，避免汇总与批次重复计算。
  const batchRow = (w) => w.aside === true && !!w.runsOutAt && !w.amount && !w.limit && !!w.display

  const expiringValueOf = (a, now) => {
    const all = windowsOf(a).filter((w) => w.runsOutAt)
    const batches = all.filter(batchRow)
    const aside = all.filter((w) => w.aside)
    const rows = batches.length ? batches : aside.length ? aside : all
    const future = rows
      .map((w) => ({ at: toMs(w.runsOutAt), amount: w.runsOut, unit: w.unit }))
      .filter((r) => Number.isFinite(r.at) && r.at >= now && r.at <= now + EXPIRY_WINDOW_MS)
      .sort((x, y) => x.at - y.at)
    const provider = isRecord(a) ? scalar(a.provider) : ""
    // 与主页面一致，Trae CN/Global 最多只取最近到期的 3 条
    const within = provider === "trae-cn" || provider === "trae-global" ? future.slice(0, 3) : future
    // 不同单位的数值不能直接相加，按单位汇总后取最大单项作为排序指标。
    const totals = new Map()
    for (const r of within) {
      if (!finite(r.amount)) continue
      const unit = unitLabel(r.unit)
      totals.set(unit, (totals.get(unit) || 0) + r.amount)
    }
    let best = -Infinity
    for (const total of totals.values()) best = Math.max(best, total)
    return Number.isFinite(best) ? best : -1
  }

  const soonestOf = (a, now) => {
    let best = Infinity
    const consider = (value) => {
      const t = toMs(value)
      if (Number.isFinite(t) && t >= now && t < best) best = t
    }
    for (const w of windowsOf(a)) {
      consider(w.resetsAt)
      consider(w.runsOutAt)
    }
    if (isRecord(a)) consider(a.until)
    return best
  }

  function sortAccounts(accounts, ui = {}, now = Date.now()) {
    if (!Array.isArray(accounts)) return []
    const at = finite(now) ? now : Date.now()
    const opts = isRecord(ui) ? ui : {}
    const sort = typeof opts.sort === "string" ? opts.sort : "soonest"
    const pinned = new Set(
      Array.isArray(opts.pinned) ? opts.pinned.filter((k) => typeof k === "string" && k) : []
    )

    // 预先算好每条排序用的指标，比较器里不再重复遍历窗口
    const rows = accounts.map((a, i) => {
      const row = { a, i, pinned: pinned.has(accountKey(a)), metric: 0 }
      if (sort === "used") row.metric = maxUsedOf(a)
      else if (sort === "expiring") row.metric = expiringValueOf(a, at)
      else if (sort !== "provider") row.metric = soonestOf(a, at)
      return row
    })

    rows.sort((x, y) => {
      // 置顶账户永远在前，两组内部各自按当前规则排序
      const pinDiff = Number(y.pinned) - Number(x.pinned)
      if (pinDiff) return pinDiff
      let diff = 0
      if (sort === "provider") {
        diff = compareText(providerName(x.a), providerName(y.a)) ||
          compareText(accountName(x.a), accountName(y.a))
      } else if (sort === "used" || sort === "expiring") {
        diff = ascending(y.metric, x.metric)
      } else {
        diff = ascending(x.metric, y.metric)
      }
      // 并列时保持原顺序，保证稳定排序
      return diff || x.i - y.i
    })

    return rows.map((row) => row.a)
  }

  // 金额：整数带千分位，非整数保留两位小数
  const fmtAmount = (n) => {
    if (!finite(n)) return ""
    const v = Math.round(n * 100) / 100
    if (Number.isInteger(v)) return v.toLocaleString(locale())
    return v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }

  // 按单位汇总后取金额最大的前 2 个单位；单位文本来自数据，必须转义
  const unitSummary = (groups) => {
    const entries = [...groups.entries()].sort((x, y) =>
      y[1] - x[1] || compareText(x[0], y[0]))
    const shown = entries.slice(0, 2).map(([unit, total]) => {
      const num = esc(fmtAmount(total))
      return unit ? `${num} ${esc(unit)}` : num
    })
    let html = shown.join(" · ")
    if (entries.length > 2) html += ` ${esc(tr("等 {n} 种单位", { n: entries.length }))}`
    return html
  }

  // 复用现有统计卡片结构；value 为自家拼好的安全 HTML，note 为纯文本统一转义
  const tile = (label, valueHtml, note) => `<div class="tile">
    <span class="tile-label">${esc(label)}</span>
    <span class="tile-value">${valueHtml}</span>
    <span class="tile-note">${esc(note)}</span>
  </div>`

  function expiringSoonTile(events, now) {
    const end = now + EXPIRY_WINDOW_MS
    const sums = new Map()
    let count = 0
    for (const e of Array.isArray(events) ? events : []) {
      if (!isRecord(e) || e.type !== "expire" || !finite(e.amount)) continue
      const at = toMs(e.at)
      if (!Number.isFinite(at) || at < now || at > end) continue
      count += 1
      const unit = unitLabel(e.unit)
      sums.set(unit, (sums.get(unit) || 0) + e.amount)
    }
    const value = count ? unitSummary(sums) : "—"
    const note = count ? tr("{count} 个作废事件", { count }) : tr("没有即将作废的积分")
    return tile(tr("3 天内作废"), value, note)
  }

  function failedTile(accounts) {
    let failed = 0
    for (const a of Array.isArray(accounts) ? accounts : []) {
      if (isRecord(a) && !QE.accountState?.isHiddenNoWindow?.(a) &&
        (QE.accountState ? QE.accountState.isRealFailure(a) : !!a.error && String(a.error).trim() !== "")) failed += 1
    }
    const note = failed ? tr("可勾选“只看读取失败”查看") : tr("全部账号读取正常")
    return tile(tr("读取失败"), String(failed), note)
  }

  function extraStats(accounts, events, now = Date.now()) {
    const at = finite(now) ? now : Date.now()
    return [
      expiringSoonTile(events, at),
      failedTile(accounts),
    ].join("")
  }

  function applyCompact(compact) {
    const body = typeof document !== "undefined" ? document.body : null
    if (!body || !body.classList) return
    body.classList.toggle("compact", !!compact)
  }

  QE.view = { sortAccounts, extraStats, applyCompact }
})()
