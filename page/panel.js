(() => {
  const QE = (window.QE = window.QE || {})
  const POLL_MS = 30_000
  const MAX_ITEMS = 6
  const DAY_MS = 86_400_000
  // 已经过去一小时内的到期事件仍保留，用“已过”着色提示
  const PAST_KEEP_MS = 3_600_000
  // 积分作废只展示 3 天内，边界与主页面一致留 2 小时余量
  const SOON_MS = 3 * DAY_MS + 2 * 3_600_000
  const WINDOW_NAMES = {
    "Credits": "积分",
    "Extra credits": "额外积分",
    "Total credits": "总积分",
    "Prepaid credits": "预付积分",
    "5 hours": "5 小时",
    "7 days": "7 天",
  }
  const WORKBUDDY_WINDOW_NAMES = { ...WINDOW_NAMES, "Credits": "套餐积分" }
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
  const TAGS = {
    reset: ["重置", "reset"],
    expire: ["积分作废", "expire"],
    until: ["套餐到期", "until"],
  }

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

  const count = (n) => {
    if (n === null || n === undefined || !Number.isFinite(n)) return ""
    return Number.isInteger(n) ? String(n) : n.toFixed(2)
  }

  const timeOf = (value) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN
    if (typeof value === "string" && value) return new Date(value).getTime()
    return NaN
  }

  // 当前界面语言：i18n 未加载时按中文显示
  function lang() {
    try {
      const value = QE.i18n?.lang?.()
      return value === "en" ? "en" : "zh"
    } catch {
      return "zh"
    }
  }

  function t(text, params) {
    try {
      const fn = QE.i18n?.t
      if (typeof fn === "function") return fn(text, params)
    } catch {
      // 回退到原文
    }
    return String(text ?? "")
  }

  function accountName(a) {
    return a?.alias || a?.user || a?.name || a?.provider || t("账号")
  }

  function providerName(a) {
    return a?.providerName || a?.name || PROVIDER_NAMES[a?.provider] || a?.provider || ""
  }

  // 孤立代理字符会让 encodeURIComponent 抛错，降级为空串避免面板无法更新。
  const encodePart = (x) => {
    try {
      return encodeURIComponent(String(x ?? ""))
    } catch {
      return ""
    }
  }

  // 与契约一致的账号 key，只用于去重
  function accountKey(a) {
    return [a?.provider, a?.user, a?.alias, a?.name, a?.from].map(encodePart).join("|")
  }

  function unitLabel(unit) {
    const raw = String(unit ?? "")
    if (!raw) return ""
    if (lang() === "en") return raw
    return UNIT_NAMES[raw.toLowerCase()] || raw
  }

  // 窗口名沿用主页面映射；英文界面直接显示插件给的英文原名
  function windowLabel(name, provider) {
    const raw = String(name ?? "").trim()
    if (!raw) return t("额度")
    if (lang() === "en") return raw
    const names = provider === "workbuddy" || provider === "workbuddy-ai" ? WORKBUDDY_WINDOW_NAMES : WINDOW_NAMES
    return names[raw] || raw
  }

  function fmtAbs(value) {
    const ms = timeOf(value)
    if (!Number.isFinite(ms)) return ""
    const d = new Date(ms)
    return d.toLocaleString(lang() === "en" ? "en-US" : "zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    })
  }

  // 简短倒计时：天/小时/分/秒，例如“2 天 3 小时后”“已过 5 分钟”
  function fmtRel(at, now = Date.now()) {
    const msAt = timeOf(at)
    if (!Number.isFinite(msAt)) return ""
    const past = msAt < now
    const diff = Math.abs(msAt - now)
    const days = Math.floor(diff / DAY_MS)
    const hours = Math.floor((diff % DAY_MS) / 3_600_000)
    const minutes = Math.floor((diff % 3_600_000) / 60_000)
    const seconds = Math.floor((diff % 60_000) / 1000)
    const en = lang() === "en"
    let span
    if (days) span = en ? `${days}d ${hours}h` : `${days} 天 ${hours} 小时`
    else if (hours) span = en ? `${hours}h ${minutes}m` : `${hours} 小时 ${minutes} 分`
    else if (minutes) span = en ? `${minutes}m ${seconds}s` : `${minutes} 分 ${seconds} 秒`
    else span = en ? `${seconds}s` : `${seconds} 秒`
    if (past) return en ? `${span} ago` : `已过 ${span}`
    return en ? `in ${span}` : `${span}后`
  }

  function urgency(at, now = Date.now()) {
    const ms = timeOf(at)
    if (!Number.isFinite(ms)) return ""
    const left = ms - now
    if (left < 0) return "past"
    if (left < DAY_MS) return "urgent"
    if (left < 7 * DAY_MS) return "soon"
    return ""
  }

  function amountText(amount, unit) {
    if (!Number.isFinite(amount)) return ""
    const num = count(amount)
    const label = unitLabel(unit)
    const tail = label ? ` ${label}` : ""
    return lang() === "en" ? `${num}${tail} left` : `剩 ${num}${tail}`
  }

  // 一个批次就是一份积分包：数量放在 display 里，没有总量的百分比。
  function batchRow(w) {
    return w.aside === true && !!w.runsOutAt && !w.amount && !w.limit && !!w.display
  }

  // 从所有账户的窗口收集到期事件：积分作废、重置、套餐到期
  function collectEvents(accounts, now = Date.now()) {
    const out = []
    if (!Array.isArray(accounts)) return out
    const seen = new Set()
    const minAt = now - PAST_KEEP_MS
    for (const a of accounts) {
      if (!a || typeof a !== "object") continue
      const who = accountName(a)
      const provider = providerName(a)
      const key = accountKey(a)
      const push = (ev) => {
        if (!Number.isFinite(ev.at) || ev.at < minAt) return
        const dedupe = [key, ev.type, ev.at, ev.win, Number.isFinite(ev.amount) ? ev.amount : "", ev.unit || ""].join("|")
        if (seen.has(dedupe)) return
        seen.add(dedupe)
        out.push(ev)
      }
      const until = timeOf(a.until)
      if (Number.isFinite(until)) {
        push({ at: until, type: "until", who, provider, win: "", amount: null, unit: "" })
      }
      const windows = Array.isArray(a.windows) ? a.windows : []
      for (const w of windows) {
        if (!w || typeof w !== "object") continue
        const win = w.name ? windowLabel(w.name, a.provider) : ""
        const reset = timeOf(w.resetsAt)
        if (Number.isFinite(reset)) {
          push({ at: reset, type: "reset", who, provider, win, amount: null, unit: "" })
        }
      }
      // 与主页面一致：有批次窗口时只列批次，避免汇总窗口与批次把同一批积分说两遍。
      const withExpiry = windows.filter((w) => w && typeof w === "object" && w.runsOutAt)
      const batches = withExpiry.filter(batchRow)
      const aside = withExpiry.filter((w) => w.aside)
      const rows = batches.length ? batches : aside.length ? aside : withExpiry
      const future = rows
        .map((w) => ({ w, at: timeOf(w.runsOutAt) }))
        .filter(({ at }) => Number.isFinite(at) && at >= now && at <= now + SOON_MS)
        .sort((x, y) => x.at - y.at)
      // Trae 客户端只列最近到期的 3 个积分包，这里在 3 天范围内同样最多保留 3 条。
      const within = a.provider === "trae-cn" || a.provider === "trae-global" ? future.slice(0, 3) : future
      for (const { w, at } of within) {
        push({
          at,
          type: "expire",
          who,
          provider,
          win: w.name ? windowLabel(w.name, a.provider) : "",
          amount: Number.isFinite(w.runsOut) ? w.runsOut : null,
          unit: typeof w.unit === "string" ? w.unit : "",
        })
      }
    }
    out.sort((x, y) => x.at - y.at)
    return out
  }

  function rowHTML(e, now) {
    const tag = TAGS[e.type] || TAGS.reset
    const provider = e.provider && e.provider !== e.who
      ? `<span class="qe-provider">${esc(e.provider)}</span>`
      : ""
    const win = e.win ? `<span class="qe-win">${esc(e.win)}</span>` : ""
    const amount = e.type === "expire" && Number.isFinite(e.amount)
      ? `<span class="qe-amount">${esc(amountText(e.amount, e.unit))}</span>`
      : ""
    return `<li class="qe-ev ${tag[1]}">
      <span class="qe-tag ${tag[1]}">${esc(t(tag[0]))}</span>
      <span class="qe-who">${esc(e.who)}</span>
      ${provider}
      ${win}
      ${amount}
      <span class="qe-when">
        <span class="qe-cd ${urgency(e.at, now)}" data-at="${e.at}">${esc(fmtRel(e.at, now))}</span>
        <small class="qe-abs">${esc(fmtAbs(e.at))}</small>
      </span>
    </li>`
  }

  function emptyHTML(html, error = false) {
    return `<div class="qe-panel-empty${error ? " error" : ""}">${html}</div>`
  }

  function render() {
    const root = document.getElementById("panel")
    if (!root) return
    try {
      const data = window.__MAGPIE_QUOTA_EXPIRY__
      const now = Date.now()
      if (!data || typeof data !== "object") {
        root.innerHTML = emptyHTML(`${esc(t("正在等待额度数据"))}<small>${esc(t("插件宿主启动后会写入 page/data.js。"))}</small>`)
        return
      }
      const rawAccounts = Array.isArray(data.accounts) ? data.accounts : null
      const accounts = rawAccounts && QE.accountState ? QE.accountState.visibleAccounts(rawAccounts) : rawAccounts
      const error = data.error ? String(data.error) : ""
      if (!accounts) {
        const detail = error || t("没能从网关读到额度。")
        root.innerHTML = emptyHTML(`${esc(t("数据读取失败"))}<small>${esc(detail)}</small>`, true)
        return
      }
      if (!accounts.length) {
        if (error) {
          root.innerHTML = emptyHTML(`${esc(t("数据读取失败"))}<small>${esc(error)}</small>`, true)
        } else {
          root.innerHTML = emptyHTML(esc(t("没有已登录的账户")))
        }
        return
      }
      const events = collectEvents(accounts, now)
      if (!events.length) {
        root.innerHTML = emptyHTML(esc(t("没有已知的重置、作废或套餐到期时间。")))
        return
      }
      const banner = error
        ? `<div class="qe-panel-banner">${esc(t("上次读取失败："))}${esc(error)}</div>`
        : ""
      const rows = events.slice(0, MAX_ITEMS).map((e) => rowHTML(e, now)).join("")
      root.innerHTML = `${banner}<ul class="qe-events">${rows}</ul>`
    } catch {
      // 渲染失败时保留现有内容
    }
  }

  // 每秒只更新倒计时文本与颜色，不改列表结构
  function tick() {
    try {
      const now = Date.now()
      for (const el of document.querySelectorAll(".qe-cd[data-at]")) {
        const at = Number(el.dataset?.at ?? el.getAttribute("data-at"))
        if (!Number.isFinite(at)) continue
        const text = fmtRel(at, now)
        if (el.textContent !== text) el.textContent = text
        const cls = `qe-cd ${urgency(at, now)}`.trim()
        if (el.className !== cls) el.className = cls
      }
    } catch {
      // 忽略
    }
  }

  let loading = false
  let tickTimer = 0
  let pollTimer = 0

  // CSP 安全的整页重读：插入本地 data.js 脚本，加载完移除
  function loadData() {
    if (loading) return
    loading = true
    try {
      const script = document.createElement("script")
      script.src = `data.js?t=${Date.now()}`
      const done = () => {
        loading = false
        try {
          script.remove()
        } catch {
          // 忽略
        }
        render()
      }
      script.onload = done
      script.onerror = done
      document.head.appendChild(script)
    } catch {
      loading = false
    }
  }

  function startTimers() {
    stopTimers()
    tickTimer = setInterval(tick, 1000)
    pollTimer = setInterval(() => {
      if (!document.hidden) loadData()
    }, POLL_MS)
  }

  function stopTimers() {
    if (tickTimer) {
      clearInterval(tickTimer)
      tickTimer = 0
    }
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = 0
    }
  }

  function onVisibilityChange() {
    try {
      if (document.hidden) {
        stopTimers()
      } else {
        loadData()
        startTimers()
        tick()
      }
    } catch {
      // 忽略
    }
  }

  async function start() {
    try {
      await Promise.resolve(window.magpie?.ready).catch(() => {})
    } catch {
      // 不在 magpie 里打开时没有 bridge，面板照样能画
    }
    try {
      QE.i18n?.init?.({ root: document, observe: true })
    } catch {
      // i18n 失败不影响面板
    }
    try {
      window.magpie?.onTheme?.(() => {
        try {
          render()
        } catch {
          // 忽略
        }
        try {
          QE.i18n?.translateDom?.(document)
        } catch {
          // 忽略
        }
      })
    } catch {
      // 没有 bridge 时忽略
    }
    render()
    startTimers()
    try {
      document.addEventListener("visibilitychange", onVisibilityChange)
    } catch {
      // 忽略
    }
  }

  QE.panel = {
    render,
    loadData,
    tick,
    collectEvents,
    fmtRel,
    fmtAbs,
    accountKey,
    accountName,
    providerName,
    windowLabel,
    unitLabel,
    amountText,
    esc,
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start)
  } else {
    start()
  }
})()
