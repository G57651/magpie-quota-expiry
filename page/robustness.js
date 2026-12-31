// 功能 5：数据容错与失败账号汇总（纯函数，加载时不碰 DOM）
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

  const langEn = () => {
    try {
      return !!(QE.i18n && typeof QE.i18n.lang === "function" && QE.i18n.lang() === "en")
    } catch {
      return false
    }
  }

  const pad = (n) => String(n).padStart(2, "0")

  // 时长：分钟级至少显示 1 分钟，避免出现“0 分钟”。
  const formatAge = (ms) => {
    const n = Number(ms)
    const total = Number.isFinite(n) && n > 0 ? n : 0
    const minutes = Math.floor(total / 60_000)
    if (minutes < 60) return tr("{n} 分钟", { n: Math.max(1, minutes) })
    const hours = Math.floor(total / 3_600_000)
    if (hours < 48) {
      const rest = Math.floor((total % 3_600_000) / 60_000)
      return tr("{n} 小时 {m} 分钟", { n: hours, m: rest })
    }
    const days = Math.floor(total / 86_400_000)
    const restHours = Math.floor((total % 86_400_000) / 3_600_000)
    return tr("{n} 天 {m} 小时", { n: days, m: restHours })
  }

  const validRaw = (value) =>
    (typeof value === "string" && value.trim() !== "") ||
    (typeof value === "number" && Number.isFinite(value)) ||
    value instanceof Date

  // 数据生成时间与当前时间的差距；generatedAt 无效时不判为过期。
  const staleInfo = (data, now = Date.now(), thresholdMs = 180_000) => {
    const raw = data?.generatedAt
    const date = validRaw(raw) ? new Date(raw) : null
    const generatedMs = date ? date.getTime() : NaN
    if (!Number.isFinite(generatedMs)) {
      return { stale: false, ageMs: null, ageText: "", generatedText: "" }
    }
    const at = Number.isFinite(now) ? now : Date.now()
    const limit = Number.isFinite(thresholdMs) && thresholdMs >= 0 ? thresholdMs : 180_000
    const ageMs = at - generatedMs
    const generatedText =
      `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    return { stale: ageMs > limit, ageMs, ageText: formatAge(ageMs), generatedText }
  }

  // 只有登录失效等账号问题才算读取失败；无额度窗口且非账号失效的账户隐藏。
  const hasError = (a) => (QE.accountState ? QE.accountState.isRealFailure(a) : !!a?.error && String(a.error).trim() !== "")

  const failedAccounts = (accounts) =>
    Array.isArray(accounts) ? accounts.filter((a) => a && typeof a === "object" && !QE.accountState?.isHiddenNoWindow?.(a) && hasError(a)) : []

  const failedCount = (accounts) => failedAccounts(accounts).length

  const pick = (value) => (value === null || value === undefined ? "" : String(value).trim())

  const accountName = (a) => pick(a?.alias) || pick(a?.user) || pick(a?.name) || pick(a?.provider) || tr("账号")

  // 失败账号简称：最多 max 个名字，超出时标注总数。
  const formatFailedBrief = (accounts, max = 3) => {
    const failed = failedAccounts(accounts)
    if (!failed.length) return ""
    const n = Number(max)
    const limit = Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 3
    const names = failed.slice(0, limit).map(accountName).join(langEn() ? ", " : "、")
    return failed.length > limit ? `${names} ${tr("等 {n} 个", { n: failed.length })}` : names
  }

  const banners = ({ data, accounts, now = Date.now(), generatedText = "" } = {}) => {
    const list = Array.isArray(accounts)
      ? accounts
      : Array.isArray(data?.accounts)
        ? data.accounts
        : []
    const out = []

    const error = data?.error
    if (error !== null && error !== undefined && String(error).trim() !== "") {
      const text = tr("上次读取失败：{error}。下面是上一次的读数。", { error })
      out.push(`<div class="banner banner-error">${esc(text)}</div>`)
    }

    const n = failedCount(list)
    if (n > 0) {
      const brief = formatFailedBrief(list)
      const text = tr("{n} 个账号读取失败：{brief}。可勾选“只看读取失败”查看。", { n, brief })
      out.push(`<div class="banner banner-failed">${esc(text)}</div>`)
    }

    const info = staleInfo(data, now)
    if (info.stale) {
      const gen = generatedText ? String(generatedText) : info.generatedText
      const text = tr("数据已 {age}未更新（生成于 {gen}），插件宿主可能已停止；页面会自动重试。", { age: info.ageText, gen })
      out.push(`<div class="banner banner-stale">${esc(text)}</div>`)
    }

    return out.join("")
  }

  const retryDelay = (attempt) => {
    const n = Number(attempt)
    const a = Number.isFinite(n) ? Math.max(0, n) : 0
    return Math.min(2000 * 2 ** a, 30_000)
  }

  QE.robustness = { formatAge, staleInfo, failedAccounts, failedCount, formatFailedBrief, banners, retryDelay }
})()
