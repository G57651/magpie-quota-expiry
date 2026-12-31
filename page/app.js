const POLL_MS = 30_000
const RETRY_MS = 2_000
const DAY_MS = 86_400_000
const SOON_DAYS = 3
// 厂商的到期时刻带秒，给第 3 天边界留 2 小时，避免刚好跨过 72 小时的条目被漏掉。
const SOON_MS = SOON_DAYS * DAY_MS + 2 * 3_600_000
const FUTURE_WINDOW_MS = 60 * 60 * 1000 // 过期事件已过去一小时内仍列出
const WINDOW_NAMES = {
  "Credits": "积分",
  "Extra credits": "额外积分",
  "Total credits": "总积分",
  "Prepaid credits": "预付积分",
  "5 hours": "5 小时",
  "7 days": "7 天",
}
const WORKBUDDY_WINDOW_NAMES = { ...WINDOW_NAMES, "Credits": "套餐积分" }
const PLAN_NAMES = {
  "Free plan": "免费套餐",
  "Free Plan": "免费套餐",
  "Free": "免费",
  "Credits": "积分",
  "Personal API key": "个人 API 密钥",
}
// 这两个插件把每个积分包写成一个只展示的额度窗口，由下面的到期表列出；
// 窗口表只保留汇总。
const BATCH_PROVIDERS = new Set(["trae-cn", "trae-global", "workbuddy", "workbuddy-ai"])
// 一个批次就是一份积分包：数量放在 display 里，没有总量的百分比，
// 只在到期表里出现一次。
function batchRow(w) {
  return w.aside === true && !!w.runsOutAt && !w.amount && !w.limit && !!w.display
}

// 插件的单位是英文，页面有中文说法就用中文。
const UNIT_NAMES = {
  credit: "积分",
  credits: "积分",
  token: "Token",
  tokens: "Token",
  usd: "美元",
  cny: "元",
}

const PROVIDER_NAMES = {
  "raccoon": "商汤小浣熊",
  "trae-cn": "Trae CN",
  "trae-global": "Trae Global",
  "workbuddy": "WorkBuddy",
  "workbuddy-ai": "WorkBuddy AI",
  "sensenova-token-plan": "商汤日日新",
  "intern-inkstone": "书生·端砚",
}

const PROVIDER_ICONS = {}

const QE = window.QE || {}
const settings = QE.settings || null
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

const app = document.getElementById("app")
const sub = document.getElementById("sub")
const stats = document.getElementById("stats")
const toolbar = document.getElementById("toolbar")
const sortSelect = document.getElementById("sort")
const onlyExpiring = document.getElementById("only-expiring")
const onlyErrors = document.getElementById("only-errors")
const refreshButton = document.getElementById("refresh")
const queryInput = document.getElementById("q")
const platformSelect = document.getElementById("platform")
const withinSelect = document.getElementById("within")
const clearButton = document.getElementById("clear-filters")
const resultCount = document.getElementById("result-count")
const settingsPanel = document.getElementById("settings")
const settingsLists = document.getElementById("settings-lists")

const fallbackUi = {
  sort: "soonest",
  platform: "",
  within: "",
  onlyExpiring: false,
  onlyErrors: false,
  urgentDays: 1,
  soonDays: 7,
  compact: false,
  pinned: [],
  hidden: [],
  hiddenProviders: [],
}

let ui = settings ? settings.normalizeUi({}) : { ...fallbackUi }
let loadedOptions = {}
let prefsTimer = 0
let prefsSaving = false
let prefsAgain = false
let pendingPlatform = null
let platformSig = null
let timelineDay = ""
let lastData = null

let loading = false
let waitingTimer = 0
let waitAttempts = 0
let pollTimer = 0
let tickTimer = 0

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

const count = (n) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return ""
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

const time = (value) => (value ? new Date(value).getTime() : NaN)
const unitLabel = (unit) => {
  const raw = String(unit ?? "").trim()
  if (!raw) return ""
  if (langEn()) return raw
  return UNIT_NAMES[raw.toLowerCase()] || raw
}
const windowLabel = (name, provider) => {
  const names = provider === "workbuddy" || provider === "workbuddy-ai" ? WORKBUDDY_WINDOW_NAMES : WINDOW_NAMES
  return names[name] || name
}
const planLabel = (name) => PLAN_NAMES[name] || name

function fmtAbs(value) {
  if (!value) return ""
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString(locale(), {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  })
}

// fmtWhen is the same moment in two short lines, "2026/12/19" and
// "00:00:44", so a column of them stays narrow and still lines up. With
// short, the year is left out ("12/19"): the countdown beside it says how
// far off it is, and a window table has four columns to fit.
function fmtWhen(value, short = false) {
  if (!value) return ""
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ""
  const opts = short
    ? { month: "2-digit", day: "2-digit" }
    : { year: "numeric", month: "2-digit", day: "2-digit" }
  return {
    day: d.toLocaleDateString(locale(), opts),
    time: d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }),
  }
}

function fmtRel(value) {
  const t = time(value)
  if (!Number.isFinite(t)) return ""
  const now = Date.now()
  const past = t < now
  const ms = Math.abs(t - now)
  const days = Math.floor(ms / DAY_MS)
  const hours = Math.floor((ms % DAY_MS) / 3_600_000)
  const minutes = Math.floor((ms % 3_600_000) / 60_000)
  const seconds = Math.floor((ms % 60_000) / 1000)
  let text
  if (days) text = tr("{d} 天 {h} 小时", { d: days, h: hours })
  else if (hours) text = tr("{h} 小时 {m} 分", { h: hours, m: minutes })
  else if (minutes) text = tr("{m} 分 {s} 秒", { m: minutes, s: seconds })
  else text = tr("{s} 秒", { s: seconds })
  return past ? tr("已过 {span}", { span: text }) : tr("{span}后", { span: text })
}

// 剩余时间越短颜色越重；阈值由设置面板控制，每秒随 tick 重新判定
function urgency(value) {
  const t = time(value)
  if (!Number.isFinite(t)) return ""
  const ms = t - Date.now()
  if (ms < 0) return "past"
  const th = settings?.thresholds ? settings.thresholds(ui) : { urgentMs: DAY_MS, soonMs: 7 * DAY_MS }
  if (ms < th.urgentMs) return "urgent"
  if (ms < th.soonMs) return "soon"
  return ""
}

function cd(value) {
  return `<span class="cd ${urgency(value)}" data-at="${esc(value)}">${fmtRel(value)}</span>`
}

// stamp is a moment as two lines: the date, then the clock. It keeps the
// narrow time columns from breaking a date across lines.
function stamp(value, extra = "", short = false) {
  const when = fmtWhen(value, short)
  if (!when) return ""
  return `<span class="abs"><span class="date">${esc(when.day)}</span><span class="clock">${esc(when.time)}${extra}</span></span>`
}

function kindLabel(kind) {
  switch (kind) {
    case "subscription": return "订阅"
    case "plan": return "套餐"
    case "balance": return "余额"
    default: return kind || ""
  }
}

function accountName(a) {
  return a.alias || a.user || a.name || a.provider || "账号"
}

const providerName = (a) => a.providerName || a.name || PROVIDER_NAMES[a.provider] || a.provider || "?"
function providerIcon(a) {
  return a.providerIcon || PROVIDER_ICONS[a.provider] || ""
}

function providerMark(a, className = "provider") {
  const icon = providerIcon(a)
  const image = icon ? `<img class="provider-icon" src="${esc(icon)}" alt="">` : ""
  return `<span class="${className}${icon ? " with-icon" : ""}">${image}${esc(providerName(a))}</span>`
}

const encodePart = (x) => {
  try {
    return encodeURIComponent(String(x ?? ""))
  } catch {
    return ""
  }
}

const accountKey = (a) => (settings ? settings.accountKey(a) : [a?.provider, a?.user, a?.alias, a?.name, a?.from].map(encodePart).join("|"))

const isHidden = (a) => (settings ? settings.isHidden(a, ui) : ui.hidden.includes(accountKey(a)) || ui.hiddenProviders.includes(a?.provider))
const isPinned = (a) => (settings ? settings.isPinned(a, ui) : ui.pinned.includes(accountKey(a)))

const hasError = (a) => (QE.accountState ? QE.accountState.isRealFailure(a) : !!a?.error && String(a.error).trim() !== "")

// 优先 used；厂商只给 amount/limit 时按比例折算已用百分比。
function usedPercentOf(w) {
  if (Number.isFinite(w?.used)) return w.used
  if (Number.isFinite(w?.amount) && Number.isFinite(w?.limit) && w.limit > 0) return (w.amount / w.limit) * 100
  return null
}

function eventsOf(accounts, now = Date.now()) {
  const out = []
  for (const a of accounts) {
    const who = accountName(a)
    const provider = providerName(a)
    const providerId = a.provider || ""
    const details = expiryGroupsOf(a, now)?.rows ?? null
    for (const w of a.windows || []) {
      const win = windowLabel(w.name || "额度", providerId)
      if (w.resetsAt) out.push({ at: w.resetsAt, type: "reset", provider, who, win, account: a })
    }
    if (details) {
      // details 里的 name 已经在 expiryGroupsOf 里中文化，这里不再重复翻译。
      for (const e of details) out.push({ at: e.at, type: "expire", provider, who, win: e.name, amount: e.amount, unit: e.unit, account: a })
    }
    if (a.until) out.push({ at: a.until, type: "until", provider, who, win: "", account: a })
  }
  return out
    .filter((e) => Number.isFinite(time(e.at)))
    .sort((x, y) => time(x.at) - time(y.at))
}

function expiryGroupsOf(a, now = Date.now()) {
  // 插件把每个到期批次写成一个 aside 窗口；汇总窗口也带着最早的 runsOutAt，
  // 一起列会把同一批积分说两遍。有批次时只列批次，没有时退回汇总。
  const all = (a.windows || []).filter((w) => w.runsOutAt)
  const batches = all.filter(batchRow)
  const aside = all.filter((w) => w.aside)
  const rows = (batches.length ? batches : aside.length ? aside : all)
    .map((w) => ({
      name: windowLabel(w.name, a.provider),
      at: w.runsOutAt,
      amount: w.runsOut,
      unit: w.unit,
      provider: a.provider,
    }))
  // 所有订阅只展示 3 天内到期的积分，3 天之后的批次不再列出。
  const future = rows.filter((e) => {
    const t = time(e.at)
    return Number.isFinite(t) && t >= now && t <= now + SOON_MS
  })
  future.sort((x, y) => time(x.at) - time(y.at))
  // Trae 客户端只列最近到期的 3 个积分包，这里在 3 天范围内同样最多保留 3 条。
  const within = a.provider === "trae-cn" || a.provider === "trae-global"
    ? future.slice(0, 3)
    : future
  if (!within.length) return null
  return {
    within,
    later: [],
    rows: within,
    withinTitle: `${SOON_DAYS} 天内到期的积分`,
    laterTitle: "",
  }
}

function soonestOf(a, now = Date.now()) {
  const times = []
  const consider = (value) => {
    const t = time(value)
    if (Number.isFinite(t) && t >= now) times.push(t)
  }
  for (const w of a.windows || []) {
    consider(w.resetsAt)
    consider(w.runsOutAt)
  }
  consider(a.until)
  return times.length ? Math.min(...times) : Infinity
}

function maxUsedOf(a) {
  let max = -1
  for (const w of a.windows || []) {
    const wallet = w.balance !== null && w.balance !== undefined && !w.amount && !w.limit
    if (wallet || w.unlimited) continue
    const pct = usedPercentOf(w)
    if (pct !== null && Number.isFinite(pct)) max = Math.max(max, pct)
  }
  return max
}

function hasExpiry(a, now = Date.now()) {
  return (a.windows || []).some((w) => {
    const t = time(w.runsOutAt)
    return Number.isFinite(t) && t >= now && t <= now + SOON_MS
  })
}

// 账户上最早的一个未来到期时刻；没有就返回 Infinity，排在最后。
function nextExpiryOf(a, now = Date.now()) {
  let at = Infinity
  for (const w of a.windows || []) {
    const t = time(w.runsOutAt)
    if (Number.isFinite(t) && t >= now && t < at) at = t
  }
  return at
}

// 过滤：搜索词、平台、到期范围、只看有作废、只看失败、时间线日期取交集。
function filteredAccounts(accounts, now = Date.now(), events = []) {
  const q = String(queryInput?.value || "").trim().toLowerCase()
  const platform = ui.platform || ""
  const days = Number(ui.within || 0)
  const limit = days > 0 ? now + days * DAY_MS : Infinity
  return accounts.filter((a) => {
    if (ui.onlyExpiring && !hasExpiry(a, now)) return false
    if (ui.onlyErrors && !hasError(a)) return false
    if (platform && a.provider !== platform) return false
    if (q) {
      const hay = [accountName(a), a.providerName, a.provider, a.name, a.plan].join(" ").toLowerCase()
      if (!hay.includes(q)) return false
    }
    if (days > 0) {
      const at = nextExpiryOf(a, now)
      if (!(at <= limit)) return false
    }
    if (timelineDay) {
      if (QE.timeline?.matchesAccount) {
        if (!QE.timeline.matchesAccount(a, timelineDay, events)) return false
      } else if (!events.some((e) => e.account === a && QE.timeline?.dayKey?.(e.at) === timelineDay)) {
        return false
      }
    }
    return true
  })
}

// 平台下拉只列出当前真的有的供应商；选项没变时不重建 DOM。
function fillPlatforms(accounts) {
  if (!platformSelect) return
  const seen = new Map()
  for (const a of accounts) {
    if (!a.provider) continue
    if (!seen.has(a.provider)) seen.set(a.provider, providerName(a))
  }
  const options = [...seen.entries()].sort((x, y) => x[1].localeCompare(y[1], "zh-CN"))
  const sig = options.map(([id, name]) => `${id}\u0000${name}`).join("\u0001")
  if (sig !== platformSig) {
    platformSig = sig
    platformSelect.innerHTML = `<option value="">全部平台</option>` +
      options.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join("")
  }
  let want = pendingPlatform !== null ? pendingPlatform : (ui.platform || "")
  if (pendingPlatform !== null) pendingPlatform = null
  if (want && !seen.has(want)) {
    want = ""
    if (ui.platform) {
      ui.platform = ""
      savePrefs()
    }
  }
  platformSelect.value = want
}

function clearFilters() {
  if (queryInput) queryInput.value = ""
  timelineDay = ""
  updateUi({ platform: "", within: "", onlyExpiring: false, onlyErrors: false })
}

function tile(label, value, note) {
  return `<div class="tile">
    <span class="tile-label">${esc(label)}</span>
    <span class="tile-value">${value}</span>
    <span class="tile-note">${note}</span>
  </div>`
}

function statsHTML(accounts, events, now) {
  const nextReset = events.find((e) => e.type === "reset" && time(e.at) >= now)
  const nextExpire = events.find((e) => e.type === "expire" && time(e.at) >= now)
  const soon = events.filter((e) => time(e.at) >= now && time(e.at) - now < DAY_MS).length
  const expiring = accounts.filter((a) => hasExpiry(a, now)).length

  const base = [
    tile("账户", `${accounts.length}`, expiring ? tr("其中 {n} 个 3 天内有积分作废", { n: expiring }) : "没有会作废的积分"),
    tile("最近重置", nextReset ? cd(nextReset.at) : "—", nextReset ? `${esc(nextReset.who)} · ${esc(tr(nextReset.win))}` : "没有已知重置时间"),
    tile("最近作废", nextExpire ? cd(nextExpire.at) : "—",
      nextExpire
        ? `${esc(nextExpire.who)} · ${esc(tr(nextExpire.win))}${Number.isFinite(nextExpire.amount) ? ` · ${esc(tr("剩 {n} {unit}", { n: count(nextExpire.amount), unit: unitLabel(nextExpire.unit) }))}` : ""}`
        : "没有会作废的积分"),
    tile("24 小时内", `${soon}`, soon ? "个到期事件" : "没有到期事件"),
  ]
  const extra = QE.view?.extraStats ? QE.view.extraStats(accounts, events, now) : ""
  return base.join("") + extra
}

function eventLine(e) {
  const tags = { reset: ["重置", "reset"], expire: ["积分作废", "expire"], until: ["套餐到期", "until"] }
  const [label, cls] = tags[e.type] || tags.reset
  const amount = e.type === "expire" && Number.isFinite(e.amount)
    ? ` · ${esc(tr("剩 {n} {unit}", { n: count(e.amount), unit: unitLabel(e.unit) }))}`
    : ""
  const provider = e.provider && e.provider !== e.who ? `<span class="win">${esc(e.provider)}</span>` : ""
  // e.win 在 eventsOf 里已经本地化，不再重复翻译。
  const win = e.win ? `<span class="win">${esc(e.win)}</span>` : ""
  return `<li class="ev ${cls}">
    <span class="tag ${cls}">${label}</span>
    <span class="who">${esc(e.who)}</span>
    ${provider}
    ${win}
    <span class="when">${cd(e.at)}<small>${fmtAbs(e.at)}${amount}</small></span>
  </li>`
}

function usedCell(w, now = Date.now()) {
  const paceHtml = QE.pace?.render ? QE.pace.render(w, now) : ""
  const extra = paceHtml ? `<span class="note">${paceHtml}</span>` : ""
  const wallet = w.balance !== null && w.balance !== undefined && !w.amount && !w.limit
  if (w.unlimited) return `<span class="used-text">无限</span>${extra}`
  if (wallet) return `<span class="used-text">—</span>${extra}`
  // A text-only window ("50 RPM · 2,000,000 TPM") has no share to draw;
  // the vendor's own words are the whole reading.
  if (w.text && w.display) return `<span class="used-text muted text">${esc(w.display)}</span>${extra}`
  const used = usedPercentOf(w)
  if (used === null) return `<span class="used-text">—</span>${extra}`

  const pct = Math.min(100, Math.max(0, used))
  const level = pct >= 90 ? "high" : pct >= 75 ? "mid" : "low"
  const marks = QE.pace?.marksHTML ? QE.pace.marksHTML(w, now) : ""
  const notes = []
  if (w.display) notes.push(esc(w.display))
  if (w.aside) notes.push(esc(tr("不影响使用")))
  if (w.credits) notes.push(esc(tr("用完可继续用积分")))
  const noteParts = []
  if (notes.length) noteParts.push(notes.join(" · "))
  if (paceHtml) noteParts.push(paceHtml)
  return `<div class="used-row">
      <div class="meter ${level}"><span class="fill" style="width:${pct}%"></span>${marks}</div>
      <span class="used-text">${Math.round(used)}%</span>
    </div>
    ${noteParts.length ? `<span class="note">${noteParts.join(" · ")}</span>` : ""}`
}

function windowRow(w, provider, detailBelow = false, now = Date.now()) {
  const reset = w.resetsAt
    ? `${cd(w.resetsAt)}${stamp(w.resetsAt, "", true)}`
    : `<span class="muted">不重置</span>`

  // 积分作废列同样只显示 3 天内的到期；范围外的窗口不给出日期或倒计时。
  const runsOutT = time(w.runsOutAt)
  const soon = Number.isFinite(runsOutT) && runsOutT >= now && runsOutT <= now + SOON_MS
  let expire = `<span class="muted">—</span>`
  if (soon && detailBelow) {
    // 每个批次已经在下面逐条列出，汇总再写一次最早的日期会像多出一笔。
    expire = `<span class="muted">见下方明细</span>`
  } else if (soon) {
    expire = `${cd(w.runsOutAt)}${stamp(w.runsOutAt, "", true)}`
  }

  const balance = w.balance !== null && w.balance !== undefined
    ? `<span class="balance">${esc(w.balanceText || count(w.balance))}${w.unit ? " " + esc(unitLabel(w.unit)) : ""}</span>`
    : `<span class="muted">—</span>`
  // 重置后仍保留的额度：写在余额下面，说明这笔不会随重置消失。
  const kept = Number.isFinite(w.outlasts) && w.outlasts > 0
    ? `<span class="note">${esc(tr("重置后保留"))} ${count(w.outlasts)}${w.unit ? " " + esc(unitLabel(w.unit)) : ""}</span>`
    : ""

  return `<tr>
    <td class="win-name">${esc(windowLabel(w.name || "额度", provider))}</td>
    <td class="used">${usedCell(w, now)}</td>
    <td class="rel">${reset}</td>
    <td class="rel">${expire}</td>
    <td class="num">${balance}${kept}</td>
  </tr>`
}

function accountCard(a, now = Date.now()) {
  const meta = []
  if (a.plan) meta.push(esc(tr(planLabel(a.plan))))
  if (a.from) meta.push(`${esc(tr("来自"))} ${esc(a.from)}`)
  if (a.until) meta.push(`${esc(tr("套餐至"))} ${fmtAbs(a.until)}`)
  if (a.renew === "auto") meta.push(esc(tr("自动续费")))
  if (a.renew === "off") meta.push(esc(tr("不续费")))
  const groups = expiryGroupsOf(a, now)
  // 批次只在下面的到期表里出现一次；窗口表保留汇总和不属于批次的窗口。
  const shown = new Set((groups?.rows || []).map((e) => `${e.at}\n${e.amount}`))
  const windows = (a.windows || []).filter((w) =>
    !(batchRow(w) && (BATCH_PROVIDERS.has(a.provider) || shown.has(`${w.runsOutAt}\n${w.runsOut}`))))
  // 只有下方实际渲染了到期明细时才引用“见下方明细”。
  const batchesListed = !!groups && windows.some((w) => !batchRow(w)) && (a.windows || []).some(batchRow)
  const failed = hasError(a)
  const rows = windows.map((w) => windowRow(w, a.provider, batchesListed && !batchRow(w), now)).join("")
  const placeholder = rows || failed
    ? ""
    : `<tr><td colspan="5" class="muted">这个账号没有给出额度窗口</td></tr>`
  const error = failed ? `<tr><td colspan="5" class="muted">${esc(tr("读取失败："))}${esc(a.error)}</td></tr>` : ""
  const expiring = groups ? expiryTable(groups) : ""
  const key = accountKey(a)
  const pinned = isPinned(a)
  return `<article class="card${pinned ? " pinned" : ""}">
    <header>
      ${providerMark(a)}
      <span class="name">${esc(accountName(a))}</span>
      <span class="kind">${esc(kindLabel(a.kind))}</span>
      <span class="meta">${meta.join(" · ")}</span>
      <span class="card-actions">
        <button class="link" type="button" data-action="pin" data-account="${esc(key)}">${pinned ? "取消置顶" : "置顶"}</button>
        <button class="link" type="button" data-action="hide" data-account="${esc(key)}">隐藏</button>
      </span>
    </header>
    <div class="table-wrap">
      <table class="windows">
        <thead><tr><th>窗口</th><th>已用</th><th>重置</th><th>积分作废</th><th>余额</th></tr></thead>
        <tbody>${rows}${placeholder}${error}</tbody>
      </table>
    </div>
    ${expiring}
  </article>`
}

// expiryTable is the batches in a table of their own: a source, the moment
// it lapses, what is left and one short status. The window table's last
// column is too narrow for "作废" (it was set one character to a line), and
// the counts read better lined up than folded into a time cell.
function expiryTable(groups) {
  const body = (title, rows) => `<tbody>
    <tr class="group"><td colspan="4">${esc(title)}</td></tr>
    ${rows.length
      ? rows.map(expiringRow).join("")
      : `<tr class="expiring-empty"><td colspan="4" class="muted">没有已知的到期积分</td></tr>`}
  </tbody>`
  return `<section class="expiry">
    <div class="table-wrap">
      <table class="expiry-table">
        <thead><tr><th>来源</th><th>到期时间</th><th class="num">剩余</th><th class="status">状态</th></tr></thead>
        ${body(groups.withinTitle, groups.within)}
        ${groups.later.length ? body(groups.laterTitle, groups.later) : ""}
      </table>
    </div>
  </section>`
}

function expiringRow(e) {
  const amount = Number.isFinite(e.amount)
    ? `${count(e.amount)}${e.unit ? " " + esc(unitLabel(e.unit)) : ""}`
    : `<span class="muted">—</span>`
  return `<tr class="expiring-row">
    <td class="src">${esc(e.name || "积分")}</td>
    <td class="when">${cd(e.at)}${stamp(e.at)}</td>
    <td class="num">${amount}</td>
    <td class="status"><span class="badge">作废</span></td>
  </tr>`
}

function sortedAccounts(accounts, now = Date.now()) {
  if (QE.view?.sortAccounts) return QE.view.sortAccounts(accounts, ui, now)
  const list = [...accounts]
  if (ui.sort === "provider") {
    return list.sort((x, y) => providerName(x).localeCompare(providerName(y), "zh-CN") || accountName(x).localeCompare(accountName(y), "zh-CN"))
  }
  if (ui.sort === "used") return list.sort((x, y) => maxUsedOf(y) - maxUsedOf(x))
  return list.sort((x, y) => soonestOf(x, now) - soonestOf(y, now))
}

function syncToolbar() {
  if (sortSelect) {
    const has = [...(sortSelect.options || [])].some((o) => o.value === ui.sort)
    if (has) sortSelect.value = ui.sort
    else {
      sortSelect.value = "soonest"
      if (ui.sort !== "soonest") {
        ui.sort = "soonest"
        savePrefs()
      }
    }
  }
  if (onlyExpiring) onlyExpiring.checked = !!ui.onlyExpiring
  if (onlyErrors) onlyErrors.checked = !!ui.onlyErrors
  if (withinSelect) {
    const has = [...(withinSelect.options || [])].some((o) => o.value === ui.within)
    if (has) withinSelect.value = ui.within
    else {
      withinSelect.value = ""
      if (ui.within) {
        ui.within = ""
        savePrefs()
      }
    }
  }
  if (settings?.syncControls) settings.syncControls(ui)
  if (QE.view?.applyCompact) QE.view.applyCompact(ui.compact)
}

function scheduleRetry() {
  clearTimeout(waitingTimer)
  const delay = QE.robustness?.retryDelay ? QE.robustness.retryDelay(waitAttempts) : Math.min(RETRY_MS * 2 ** waitAttempts, 30_000)
  waitingTimer = setTimeout(loadData, delay)
  waitAttempts += 1
}

function waiting(message) {
  app.innerHTML = `<section class="empty">
    <div class="spinner" aria-hidden="true"></div>
    <h2>正在等待额度数据</h2>
    <p>${esc(message || "插件宿主启动后会写入 page/data.js。")}</p>
  </section>`
  scheduleRetry()
}

function render() {
  const data = window.__MAGPIE_QUOTA_EXPIRY__
  if (!data) {
    sub.textContent = "等待插件宿主…"
    stats.hidden = true
    toolbar.hidden = true
    if (settingsPanel) settingsPanel.hidden = true
    waiting()
    return
  }
  clearTimeout(waitingTimer)
  waitingTimer = 0

  const accounts = Array.isArray(data.accounts) ? data.accounts : null
  const generated = fmtAbs(data.generatedAt) || "未知时间"
  lastData = data

  if (!accounts) {
    stats.hidden = true
    toolbar.hidden = true
    if (settingsPanel) settingsPanel.hidden = true
    sub.textContent = tr("更新于 {when} · 读取失败", { when: generated })
    app.innerHTML = `<div class="banner banner-error">${esc(data.error || "没能从网关读到额度。")}</div>
      <section class="empty">
        <div class="spinner" aria-hidden="true"></div>
        <h2>正在等待额度数据</h2>
        <p>确认 magpie 的网关正在运行；页面每 30 秒会再试一次。</p>
      </section>`
    scheduleRetry()
    return
  }

  waitAttempts = 0
  const now = Date.now()
  const active = QE.accountState ? QE.accountState.visibleAccounts(accounts) : accounts
  const visible = active.filter((a) => !isHidden(a))
  const hiddenCount = active.length - visible.length
  sub.textContent = hiddenCount
    ? tr("更新于 {when} · {n} 个账户（已隐藏 {hidden} 个）", { when: generated, n: visible.length, hidden: hiddenCount })
    : tr("更新于 {when} · {n} 个账户", { when: generated, n: visible.length })

  stats.hidden = false
  toolbar.hidden = false
  if (settingsPanel) settingsPanel.hidden = false
  syncToolbar()
  fillPlatforms(visible)

  const events = eventsOf(visible, now)
  stats.innerHTML = statsHTML(visible, events, now)

  const shown = filteredAccounts(visible, now, events)
  const cards = sortedAccounts(shown, now)
  if (resultCount) {
    let text
    if (shown.length === visible.length) {
      text = hiddenCount
        ? tr("共 {n} 个账户（已隐藏 {hidden} 个）", { n: visible.length, hidden: hiddenCount })
        : tr("共 {n} 个账户", { n: visible.length })
    } else {
      text = hiddenCount
        ? tr("显示 {shown} / {total} 个账户（已隐藏 {hidden} 个）", { shown: shown.length, total: visible.length, hidden: hiddenCount })
        : tr("显示 {shown} / {total} 个账户", { shown: shown.length, total: visible.length })
    }
    resultCount.textContent = text
  }
  if (settingsLists && settings?.renderLists) settingsLists.innerHTML = settings.renderLists(active, ui)

  const upcoming = events.filter((e) => time(e.at) >= now - FUTURE_WINDOW_MS)
  const shownSet = new Set(shown)
  const upcomingShown = upcoming.filter((e) => shownSet.has(e.account))

  const next = `<section class="next">
    <h2>最近的到期${upcomingShown.length ? `<span class="section-count">${upcomingShown.length}</span>` : ""}</h2>
    ${upcomingShown.length
      ? `<ul class="events">${upcomingShown.slice(0, 6).map(eventLine).join("")}</ul>`
      : `<p class="muted">没有已知的重置、作废或套餐到期时间。</p>`}
  </section>`

  const timeline = QE.timeline?.render ? QE.timeline.render(events, { selectedDay: timelineDay, now }) : ""
  const banners = QE.robustness?.banners
    ? QE.robustness.banners({ data, accounts: visible, now })
    : (data.error ? `<div class="banner">上次读取失败：${esc(data.error)}。下面是上一次的读数。</div>` : "")
  const list = cards.length
    ? `<section class="cards">${cards.map((a) => accountCard(a, now)).join("")}</section>`
    : `<section class="empty"><p>没有符合筛选条件的账户。</p></section>`

  const notices = banners ? `<div class="banners">${banners}</div>` : ""
  const overview = `<div class="overview-grid">${next}${timeline}</div>`
  app.innerHTML = notices + overview + list
  if (QE.i18n?.translateDom) {
    try {
      QE.i18n.translateDom(app)
    } catch {
      // 翻译失败不影响主要数据展示
    }
  }
}

function loadData() {
  if (loading) return
  loading = true
  const script = document.createElement("script")
  script.src = `data.js?t=${Date.now()}`
  const done = () => {
    loading = false
    script.remove()
    render()
  }
  script.onload = done
  script.onerror = done
  document.head.appendChild(script)
}

function tick() {
  for (const el of document.querySelectorAll("[data-at]")) {
    const at = el.dataset?.at ?? el.getAttribute("data-at")
    el.textContent = fmtRel(at)
    el.className = `cd ${urgency(at)}`
  }
}

function updateUi(patch) {
  ui = settings ? settings.normalizeUi({ ...ui, ...patch }) : { ...ui, ...patch }
  savePrefs()
  render()
}

function togglePinned(key) {
  if (!key) return
  const next = new Set(ui.pinned)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  updateUi({ pinned: [...next] })
}

function hideAccount(key) {
  if (!key) return
  const hidden = new Set(ui.hidden)
  hidden.add(key)
  const pinned = new Set(ui.pinned)
  pinned.delete(key)
  updateUi({ hidden: [...hidden], pinned: [...pinned] })
}

function findUp(start, root, test) {
  let cur = start
  while (cur && cur !== root) {
    if (typeof cur.getAttribute === "function" && test(cur)) return cur
    cur = cur.parentNode || cur.parentElement || null
  }
  return null
}

function onAppClick(event) {
  if (!event?.target) return
  const target = findUp(event.target, app, (el) => {
    const day = el.getAttribute("data-day")
    const action = el.getAttribute("data-action")
    return Boolean(day || action)
  })
  if (!target) return
  const day = target.getAttribute("data-day")
  if (day) {
    timelineDay = timelineDay === day ? "" : day
    render()
    return
  }
  const action = target.getAttribute("data-action")
  if (action === "clear-timeline-day") {
    timelineDay = ""
    render()
  } else if (action === "pin") {
    togglePinned(target.getAttribute("data-account") || "")
  } else if (action === "hide") {
    hideAccount(target.getAttribute("data-account") || "")
  }
}

function savePrefs() {
  clearTimeout(prefsTimer)
  prefsTimer = setTimeout(persistPrefs, 1000)
}

async function persistPrefs() {
  const bridge = window.magpie?.options
  if (!bridge || typeof bridge.set !== "function") return
  if (prefsSaving) {
    prefsAgain = true
    return
  }
  prefsSaving = true
  try {
    const next = {
      ...loadedOptions,
      ui: {
        ...ui,
        pinned: [...ui.pinned],
        hidden: [...ui.hidden],
        hiddenProviders: [...ui.hiddenProviders],
      },
    }
    await bridge.set(next)
    loadedOptions = next
  } catch {
    // 偏好保存失败不阻塞页面
  } finally {
    prefsSaving = false
    if (prefsAgain) {
      prefsAgain = false
      persistPrefs()
    }
  }
}

async function restorePrefs() {
  try {
    const bridge = window.magpie?.options
    if (!bridge || typeof bridge.get !== "function") return
    const raw = await bridge.get()
    loadedOptions = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
    ui = settings ? settings.normalizeUi(loadedOptions.ui) : { ...fallbackUi, ...(loadedOptions.ui || {}) }
    pendingPlatform = ui.platform || null
  } catch {
    // 读取偏好失败时使用默认值
  }
}

function startTimers() {
  if (pollTimer || tickTimer) return
  pollTimer = setInterval(loadData, POLL_MS)
  tickTimer = setInterval(tick, 1000)
}

function stopTimers() {
  clearInterval(pollTimer)
  clearInterval(tickTimer)
  pollTimer = 0
  tickTimer = 0
}

async function start() {
  try {
    await Promise.resolve(window.magpie?.ready).catch(() => {})
  } catch {
    // 不在 magpie 里打开时没有 bridge，页面照样能画
  }
  await restorePrefs()
  try {
    QE.i18n?.init?.({ observe: true })
  } catch {
    // 翻译初始化失败不影响主界面
  }
  render()
  if (!document.hidden) startTimers()
}

if (refreshButton) refreshButton.addEventListener("click", loadData)
if (sortSelect) sortSelect.addEventListener("change", () => updateUi({ sort: sortSelect.value }))
if (onlyExpiring) onlyExpiring.addEventListener("change", () => updateUi({ onlyExpiring: onlyExpiring.checked }))
if (onlyErrors) onlyErrors.addEventListener("change", () => updateUi({ onlyErrors: onlyErrors.checked }))
if (queryInput) queryInput.addEventListener("input", render)
if (platformSelect) platformSelect.addEventListener("change", () => updateUi({ platform: platformSelect.value }))
if (withinSelect) withinSelect.addEventListener("change", () => updateUi({ within: withinSelect.value }))
if (clearButton) clearButton.addEventListener("click", clearFilters)
if (app) app.addEventListener("click", onAppClick)

if (settings?.init) {
  settings.init({
    getUi: () => ui,
    getAccounts: () => {
      const accounts = lastData && Array.isArray(lastData.accounts) ? lastData.accounts : []
      return QE.accountState ? QE.accountState.visibleAccounts(accounts) : accounts
    },
    updateUi: (patch) => updateUi(patch),
  })
}

if (settingsPanel) {
  // 设置作为下拉面板：点击外部或按 Esc 时收起，避免挡住概览与卡片。
  document.addEventListener("click", (event) => {
    if (!settingsPanel.open) return
    if (settingsPanel.contains(event.target)) return
    settingsPanel.open = false
  })
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !settingsPanel.open) return
    settingsPanel.open = false
    const summary = settingsPanel.querySelector("summary")
    if (summary && typeof summary.focus === "function") summary.focus()
  })
}

if (typeof document.addEventListener === "function") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopTimers()
    } else {
      startTimers()
      tick()
      loadData()
    }
  })
}

start()
