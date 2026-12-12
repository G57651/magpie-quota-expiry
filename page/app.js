const POLL_MS = 30_000
const RETRY_MS = 2_000
const FUTURE_WINDOW_MS = 60 * 60 * 1000 // 过期事件已过去一小时内仍列出

const app = document.getElementById("app")
const sub = document.getElementById("sub")
const refreshButton = document.getElementById("refresh")

let loading = false
let waitingTimer = 0
let waitAttempts = 0

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

const count = (n) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return ""
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

function fmtAbs(value) {
  if (!value) return ""
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  })
}

function fmtRel(value) {
  if (!value) return ""
  const t = new Date(value).getTime()
  if (!Number.isFinite(t)) return ""
  const past = t < Date.now()
  let ms = Math.abs(t - Date.now())
  const days = Math.floor(ms / 86_400_000)
  const hours = Math.floor((ms % 86_400_000) / 3_600_000)
  const minutes = Math.floor((ms % 3_600_000) / 60_000)
  const seconds = Math.floor((ms % 60_000) / 1000)
  let text
  if (days) text = `${days} 天 ${hours} 小时`
  else if (hours) text = `${hours} 小时 ${minutes} 分`
  else if (minutes) text = `${minutes} 分 ${seconds} 秒`
  else text = `${seconds} 秒`
  return past ? `已过 ${text}` : `${text}后`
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

function eventsOf(accounts) {
  const out = []
  for (const a of accounts) {
    const who = accountName(a)
    for (const w of a.windows || []) {
      const win = w.name || "额度"
      if (w.resetsAt) out.push({ at: w.resetsAt, type: "reset", who, win })
      if (w.runsOutAt) out.push({ at: w.runsOutAt, type: "expire", who, win, amount: w.runsOut, unit: w.unit })
    }
    if (a.until) out.push({ at: a.until, type: "until", who, win: "" })
  }
  return out
    .filter((e) => Number.isFinite(new Date(e.at).getTime()))
    .sort((x, y) => new Date(x.at) - new Date(y.at))
}

function eventLine(e) {
  const tags = { reset: ["重置", "reset"], expire: ["积分作废", "expire"], until: ["套餐到期", "until"] }
  const [label, cls] = tags[e.type]
  const amount = e.type === "expire" && e.amount ? ` · 剩 ${count(e.amount)}${e.unit ? " " + esc(e.unit) : ""}` : ""
  return `<li>
    <span class="tag ${cls}">${label}</span>
    <span class="who">${esc(e.who)}</span>
    ${e.win ? `<span class="win">${esc(e.win)}</span>` : ""}
    <span class="when"><span data-at="${esc(e.at)}">${fmtRel(e.at)}</span><small>${fmtAbs(e.at)}${amount}</small></span>
  </li>`
}

function windowRow(w) {
  let used = "—"
  const wallet = w.balance !== null && w.balance !== undefined && !w.amount && !w.limit
  if (w.unlimited) used = "无限"
  else if (wallet) used = "—"
  else if (w.display) used = `${esc(w.display)}${Number.isFinite(w.used) ? `<span class="note">${Math.round(w.used)}%</span>` : ""}`
  else if (Number.isFinite(w.used)) used = `${Math.round(w.used)}%`
  const notes = []
  if (w.aside) notes.push("不影响使用")
  if (w.credits) notes.push("用完可继续用积分")
  if (notes.length) used += `<span class="note">${notes.join(" · ")}</span>`

  const reset = w.resetsAt
    ? `<span data-at="${esc(w.resetsAt)}">${fmtRel(w.resetsAt)}</span><span class="abs">${fmtAbs(w.resetsAt)}</span>`
    : "不重置"

  let expire = "—"
  if (w.runsOutAt) {
    expire = `<span data-at="${esc(w.runsOutAt)}">${fmtRel(w.runsOutAt)}</span><span class="abs">${fmtAbs(w.runsOutAt)}</span>`
    if (Number.isFinite(w.runsOut)) expire += `<span class="note">作废 ${count(w.runsOut)}${w.unit ? " " + esc(w.unit) : ""}</span>`
  }
  if (Number.isFinite(w.outlasts) && w.outlasts > 0) {
    expire += `<span class="note">重置后保留 ${count(w.outlasts)}${w.unit ? " " + esc(w.unit) : ""}</span>`
  }

  const balance = w.balance !== null && w.balance !== undefined
    ? `${esc(w.balanceText || count(w.balance))}${w.unit ? " " + esc(w.unit) : ""}`
    : "—"

  return `<tr>
    <td>${esc(w.name || "额度")}</td>
    <td class="num">${used}</td>
    <td class="rel">${reset}</td>
    <td class="rel">${expire}</td>
    <td class="num">${balance}</td>
  </tr>`
}

function accountCard(a) {
  const meta = []
  if (a.plan) meta.push(esc(a.plan))
  if (a.from) meta.push(`来自 ${esc(a.from)}`)
  if (a.until) meta.push(`套餐至 ${fmtAbs(a.until)}`)
  if (a.renew === "auto") meta.push("自动续费")
  if (a.renew === "off") meta.push("不续费")
  const rows = (a.windows || []).map(windowRow).join("") ||
    `<tr><td colspan="5" class="win">这个账号没有给出额度窗口</td></tr>`
  const error = a.error ? `<tr><td colspan="5" class="win">读取失败：${esc(a.error)}</td></tr>` : ""
  return `<article class="card">
    <header>
      <span class="provider">${esc(a.provider || "?")}</span>
      <span class="name">${esc(accountName(a))}</span>
      <span class="kind">${esc(kindLabel(a.kind))}</span>
      <span class="meta">${meta.join(" · ")}</span>
    </header>
    <table>
      <thead><tr><th>窗口</th><th>已用</th><th>重置</th><th>积分作废</th><th>余额</th></tr></thead>
      <tbody>${rows}${error}</tbody>
    </table>
  </article>`
}

function waiting(message) {
  app.innerHTML = `<section class="empty">
    <h2>正在等待额度数据</h2>
    <p>${esc(message || "插件宿主启动后会写入 page/data.js。")}</p>
  </section>`
  clearTimeout(waitingTimer)
  waitingTimer = setTimeout(loadData, Math.min(RETRY_MS * 2 ** waitAttempts, 30_000))
  waitAttempts += 1
}

function render() {
  const data = window.__MAGPIE_QUOTA_EXPIRY__
  if (!data) {
    sub.textContent = "等待插件宿主…"
    waiting()
    return
  }
  clearTimeout(waitingTimer)
  waitAttempts = 0

  const accounts = Array.isArray(data.accounts) ? data.accounts : null
  const events = accounts ? eventsOf(accounts) : []
  const now = Date.now()
  const upcoming = events.filter((e) => new Date(e.at).getTime() >= now - FUTURE_WINDOW_MS)

  const generated = fmtAbs(data.generatedAt) || "未知时间"
  sub.textContent = accounts
    ? `更新于 ${generated} · ${accounts.length} 个账户`
    : `更新于 ${generated} · 读取失败`

  if (!accounts) {
    app.innerHTML = `<div class="banner">${esc(data.error || "没能从网关读到额度。")}</div>`
    waiting("确认 magpie 的网关正在运行；页面每 30 秒会再试一次。")
    return
  }

  const banner = data.error
    ? `<div class="banner">上次读取失败：${esc(data.error)}。下面是上一次的读数。</div>`
    : ""

  const next = upcoming.length
    ? `<section class="next"><h2>最近的到期</h2><ul class="events">${upcoming.slice(0, 6).map(eventLine).join("")}</ul></section>`
    : `<section class="next"><h2>最近的到期</h2><p class="win">没有已知的重置、作废或套餐到期时间。</p></section>`

  const sorted = [...accounts].sort((x, y) => {
    const t = (a) => Math.min(
      ...(a.windows || []).flatMap((w) => [w.resetsAt, w.runsOutAt]).filter(Boolean).map((v) => new Date(v).getTime()),
      a.until ? new Date(a.until).getTime() : Infinity,
    )
    return t(x) - t(y)
  })

  app.innerHTML = banner + next + sorted.map(accountCard).join("")
}

function loadData() {
  if (loading) return
  loading = true
  const script = document.createElement("script")
  script.src = `data.js?t=${Date.now()}`
  script.onload = () => {
    loading = false
    script.remove()
    render()
  }
  script.onerror = () => {
    loading = false
    script.remove()
    render()
  }
  document.head.appendChild(script)
}

function tick() {
  for (const el of document.querySelectorAll("[data-at]")) {
    el.textContent = fmtRel(el.dataset.at)
  }
}

async function start() {
  try {
    await Promise.resolve(window.magpie?.ready).catch(() => {})
  } catch {
    // 不在 magpie 里打开时没有 bridge，页面照样能画
  }
  render()
  setInterval(loadData, POLL_MS)
  setInterval(tick, 1000)
}

refreshButton.addEventListener("click", loadData)
start()
