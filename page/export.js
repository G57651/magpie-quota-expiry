// 功能 6：复制摘要、打印与打印样式（加载时不查询 DOM / 不绑定事件）
(() => {
  const QE = (window.QE = window.QE || {})

  const PROVIDER_NAMES = {
    "raccoon": "商汤小浣熊",
    "trae-cn": "Trae CN",
    "trae-global": "Trae Global",
    "workbuddy": "WorkBuddy",
    "workbuddy-ai": "WorkBuddy AI",
    "sensenova-token-plan": "商汤日日新",
    "intern-inkstone": "书生·端砚",
  }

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

  const UNIT_NAMES = {
    credit: "积分",
    credits: "积分",
    token: "Token",
    tokens: "Token",
    usd: "美元",
    cny: "元",
  }

  const finite = (v) => typeof v === "number" && Number.isFinite(v)

  // 纯文本字段：转字符串并压平换行，保证一条记录只占一行
  const oneLine = (value) => String(value ?? "").replace(/[\r\n\t]+/g, " ").trim()

  const pick = (...values) => {
    for (const value of values) {
      const text = oneLine(value)
      if (text) return text
    }
    return ""
  }

  // 只查表自身的键，避免 "__proto__"/"constructor" 之类取到原型属性
  const lookup = (table, key) => {
    const k = oneLine(key)
    if (!k) return ""
    return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : ""
  }

  const count = (n) => {
    if (!finite(n)) return ""
    return Number.isInteger(n) ? String(n) : n.toFixed(2)
  }

  const unitLabel = (unit) => {
    const raw = oneLine(unit)
    if (!raw) return ""
    return lookup(UNIT_NAMES, raw.toLowerCase()) || raw
  }

  // 兼容 ISO 字符串、毫秒时间戳和 Date；其他类型一律当作无效时间
  const toMs = (value) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN
    if (typeof value !== "string" && !(value instanceof Date)) return NaN
    if (typeof value === "string" && value.trim() === "") return NaN
    const ms = new Date(value).getTime()
    return Number.isFinite(ms) ? ms : NaN
  }

  const pad = (n) => String(n).padStart(2, "0")

  // 本地时区的可读时间，沿用页面 YYYY/MM/DD HH:mm:ss 的风格
  const fmtTime = (value) => {
    const ms = toMs(value)
    if (!Number.isFinite(ms)) return ""
    const d = new Date(ms)
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  }

  const accountName = (a) => pick(a?.alias, a?.user, a?.name, a?.provider) || "账号"

  const providerName = (a) =>
    pick(a?.providerName, a?.name, lookup(PROVIDER_NAMES, a?.provider), a?.provider) || "未知"

  const windowLabel = (name, provider) => {
    const key = oneLine(name) || "额度"
    const names = provider === "workbuddy" || provider === "workbuddy-ai" ? WORKBUDDY_WINDOW_NAMES : WINDOW_NAMES
    return lookup(names, key) || key
  }

  const planLabel = (name) => {
    const key = oneLine(name)
    return key ? lookup(PLAN_NAMES, key) || key : ""
  }

  const kindLabel = (kind) => {
    switch (kind) {
      case "subscription": return "订阅"
      case "plan": return "套餐"
      case "balance": return "余额"
      default: return oneLine(kind)
    }
  }

  const usedPercentOf = (w) => {
    if (!w || typeof w !== "object") return null
    if (finite(w.used)) return w.used
    if (finite(w.amount) && finite(w.limit) && w.limit > 0) return (w.amount / w.limit) * 100
    return null
  }

  const accountKeyOf = (a) =>
    [a?.provider, a?.user, a?.alias, a?.name, a?.from].map((x) => encodeURIComponent(String(x ?? ""))).join("|")

  // 趋势预测是可选模块；缺失或抛错都不影响摘要其余部分
  const forecastNotes = (w, now) => {
    const trend = window.QE && window.QE.trend
    if (!trend || typeof trend.forecast !== "function") return []
    try {
      const result = trend.forecast(w, now)
      if (!result || !Array.isArray(result.notes)) return []
      return result.notes.map(oneLine).filter(Boolean)
    } catch {
      return []
    }
  }

  const buildEvents = (accounts, now) => {
    const out = []
    const seen = new Set()
    const add = (ev) => {
      const key = [ev.type, ev.accountKey, ev.at, ev.win, ev.amount ?? "", ev.unit ?? ""].join("\n")
      if (seen.has(key)) return
      seen.add(key)
      out.push(ev)
    }
    for (const a of accounts) {
      const name = accountName(a)
      const accountKey = accountKeyOf(a)
      const windows = Array.isArray(a?.windows) ? a.windows : []
      for (const w of windows) {
        if (!w || typeof w !== "object") continue
        const win = windowLabel(w.name, a?.provider)
        const resetMs = toMs(w.resetsAt)
        if (Number.isFinite(resetMs) && resetMs >= now) {
          add({ at: resetMs, type: "reset", label: "重置", name, accountKey, win })
        }
        const expireMs = toMs(w.runsOutAt)
        if (Number.isFinite(expireMs) && expireMs >= now) {
          add({
            at: expireMs,
            type: "expire",
            label: "积分作废",
            name,
            accountKey,
            win,
            amount: finite(w.runsOut) ? w.runsOut : null,
            unit: unitLabel(w.unit),
          })
        }
      }
      const untilMs = toMs(a?.until)
      if (Number.isFinite(untilMs) && untilMs >= now) {
        const plan = planLabel(a?.plan)
        add({
          at: untilMs,
          type: "until",
          label: "套餐到期",
          name,
          accountKey,
          win: plan ? `套餐（${plan}）` : "套餐",
        })
      }
    }
    out.sort((x, y) => x.at - y.at)
    return out
  }

  const eventLine = (ev) => {
    const parts = [`[${ev.label}] ${ev.name}`]
    if (ev.win) parts.push(ev.win)
    parts.push(fmtTime(ev.at) || "未知时间")
    if (ev.type === "expire" && finite(ev.amount)) {
      parts.push(`剩 ${count(ev.amount)}${ev.unit ? " " + ev.unit : ""}`)
    }
    return parts.join(" · ")
  }

  const filterSummary = (filters, accounts) => {
    const f = filters && typeof filters === "object" ? filters : {}
    const parts = []

    const query = oneLine(f.query)
    if (query) parts.push(`搜索“${query}”`)

    const platform = oneLine(f.platform)
    if (platform) {
      const hit = accounts.find((a) => a && a.provider === platform)
      const label = hit ? providerName(hit) : lookup(PROVIDER_NAMES, platform) || platform
      parts.push(`平台 ${label}`)
    }

    const withinRaw = oneLine(f.within)
    if (withinRaw) {
      const days = Number(withinRaw)
      parts.push(Number.isFinite(days) && days > 0 ? `${count(days)} 天内到期` : `到期范围 ${withinRaw}`)
    }

    if (f.onlyExpiring) parts.push("只看有积分作废的账户")
    if (f.onlyErrors) parts.push("只看读取失败")

    const timelineDay = oneLine(f.timelineDay)
    if (timelineDay) parts.push(`时间线日期 ${timelineDay}`)

    return parts.length ? parts.join("；") : "无（全部账户）"
  }

  const accountLines = (a, now) => {
    const lines = []
    const metaParts = [planLabel(a?.plan), kindLabel(a?.kind)].filter(Boolean)
    const meta = metaParts.length ? `（${metaParts.join("/")}）` : ""
    lines.push(`[${providerName(a)}] ${accountName(a)}${meta}`)

    const error = oneLine(a?.error)
    if (error) lines.push(`  读取失败：${error}`)

    const windows = Array.isArray(a?.windows)
      ? a.windows.filter((w) => w && typeof w === "object")
      : []
    if (!windows.length) {
      lines.push("  （没有额度窗口）")
      return lines
    }

    for (const w of windows) {
      const winName = windowLabel(w.name, a?.provider)
      const pct = usedPercentOf(w)
      const usedText = w.unlimited ? "无限" : finite(pct) ? `${count(pct)}%` : "—"
      const resetText = fmtTime(w.resetsAt) || "—"
      const expireText = fmtTime(w.runsOutAt) || "—"
      const unit = unitLabel(w.unit)

      let balanceText = "—"
      if (finite(w.balance)) {
        const raw = oneLine(w.balanceText) || count(w.balance)
        balanceText = unit ? `${raw} ${unit}` : raw
      }

      let kept = ""
      if (finite(w.outlasts) && w.outlasts > 0) {
        kept = `（重置后保留 ${count(w.outlasts)}${unit ? " " + unit : ""}）`
      }

      const notes = forecastNotes(w, now)
      const trend = notes.length ? ` · 趋势：${notes.join("；")}` : ""
      lines.push(`  - ${winName} · 已用 ${usedText} · 重置 ${resetText} · 作废 ${expireText} · 余额 ${balanceText}${kept}${trend}`)
    }
    return lines
  }

  // 摘要输出纯文本：数据原样拼接，不再做 HTML 转义，由 textarea/剪贴板承载
  function summary(state) {
    const s = state && typeof state === "object" ? state : {}
    const accounts = Array.isArray(s.accounts)
      ? s.accounts.filter((a) => a && typeof a === "object")
      : []
    const now = finite(s.now) ? s.now : Date.now()

    const lines = []
    lines.push("额度到期摘要")
    lines.push(`生成时间：${fmtTime(s.generatedAt) || "未知时间"}`)
    lines.push(`账户数量：${accounts.length} 个`)
    lines.push(`筛选条件：${filterSummary(s.filters, accounts)}`)
    const dataError = oneLine(s.dataError)
    if (dataError) lines.push(`上次读取失败：${dataError}`)

    const events = buildEvents(accounts, now)
    lines.push("")
    lines.push("最近到期")
    if (events.length) {
      for (const ev of events.slice(0, 8)) lines.push(eventLine(ev))
      if (events.length > 8) lines.push(`……另有 ${events.length - 8} 条未列出`)
    } else {
      lines.push("（未来没有已知的到期事件）")
    }

    lines.push("")
    lines.push("账户明细")
    if (!accounts.length) {
      lines.push("（没有符合筛选条件的账户）")
    } else {
      for (const a of accounts) lines.push(...accountLines(a, now))
    }
    return lines.join("\n")
  }

  let activeModal = null
  const copyTimers = new WeakMap()

  function closeActiveModal() {
    if (!activeModal) return
    const close = activeModal.close
    activeModal = null
    if (typeof close === "function") close()
  }

  function showModal(text) {
    if (typeof document === "undefined" || !document.body) return
    closeActiveModal()
    // 兜底移除残留弹层，避免重复调用叠加
    for (const el of document.querySelectorAll(".copy-modal")) el.remove()

    const overlay = document.createElement("div")
    overlay.className = "copy-modal"
    overlay.setAttribute("role", "dialog")
    overlay.setAttribute("aria-modal", "true")
    overlay.setAttribute("aria-label", "复制摘要")
    // 静态模板不含任何数据；摘要只写入 textarea.value，不拼进 HTML
    overlay.innerHTML = `<div class="copy-modal-card">
      <h2 class="copy-modal-title">复制摘要</h2>
      <p class="copy-modal-hint">当前环境无法自动写入剪贴板，请全选下面的文本后复制。</p>
      <textarea class="copy-text" readonly spellcheck="false" aria-label="额度到期摘要"></textarea>
      <div class="copy-modal-actions">
        <button class="link" type="button" data-action="close-copy-modal">关闭</button>
      </div>
    </div>`
    const textarea = overlay.querySelector(".copy-text")
    if (textarea) textarea.value = text === null || text === undefined ? "" : String(text)
    const closeButton = overlay.querySelector('[data-action="close-copy-modal"]')

    let closed = false
    const onKeyDown = (event) => {
      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault()
        close()
      }
    }
    const onOverlayClick = (event) => {
      if (event.target === overlay) close()
    }
    const close = () => {
      if (closed) return
      closed = true
      document.removeEventListener("keydown", onKeyDown)
      if (closeButton) closeButton.removeEventListener("click", close)
      overlay.removeEventListener("click", onOverlayClick)
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay)
      if (activeModal && activeModal.overlay === overlay) activeModal = null
    }

    if (closeButton) closeButton.addEventListener("click", close)
    overlay.addEventListener("click", onOverlayClick)
    document.addEventListener("keydown", onKeyDown)
    activeModal = { overlay, close }

    document.body.appendChild(overlay)
    if (textarea) {
      textarea.focus()
      textarea.select()
    }
  }

  async function copyText(text, button) {
    const value = text === null || text === undefined ? "" : String(text)
    const target = button && typeof button === "object" ? button : null

    let clipboard = null
    try {
      clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null
    } catch {
      clipboard = null
    }

    if (clipboard && typeof clipboard.writeText === "function") {
      try {
        await clipboard.writeText(value)
        if (target) {
          let state = copyTimers.get(target)
          if (!state) {
            state = { text: target.textContent || "", timer: 0 }
            copyTimers.set(target, state)
          }
          clearTimeout(state.timer)
          target.textContent = "已复制"
          state.timer = setTimeout(() => {
            target.textContent = state.text
            copyTimers.delete(target)
          }, 1500)
        }
        return true
      } catch {
        // 权限被拒或沙盒禁止写剪贴板时退回手动复制弹层
      }
    }

    showModal(value)
    return false
  }

  let handlers = {}
  const bound = new WeakSet()

  function init(nextHandlers) {
    handlers = nextHandlers && typeof nextHandlers === "object" ? nextHandlers : {}
    if (typeof document === "undefined") return

    const copyButton = document.getElementById("copy-summary")
    if (copyButton && !bound.has(copyButton)) {
      bound.add(copyButton)
      copyButton.addEventListener("click", () => {
        let state = null
        try {
          state = typeof handlers.getState === "function" ? handlers.getState() : null
        } catch {
          state = null
        }
        copyText(summary(state), copyButton)
      })
    }

    const printButton = document.getElementById("print")
    if (printButton && !bound.has(printButton)) {
      bound.add(printButton)
      printButton.addEventListener("click", () => {
        try {
          window.print?.()
        } catch {
          // 沙盒禁止打印时静默
        }
      })
    }
  }

  QE.exporter = { summary, showModal, copyText, init }
})()
