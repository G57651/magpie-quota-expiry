(() => {
  const QE = (window.QE = window.QE || {})
  const DAY_MS = 86_400_000

  // 与 app.js 一致的供应商中文名兜底；账户自带 providerName 时优先用它。
  const PROVIDER_NAMES = {
    "raccoon": "商汤小浣熊",
    "trae-cn": "Trae CN",
    "trae-global": "Trae Global",
    "workbuddy": "WorkBuddy",
    "workbuddy-ai": "WorkBuddy AI",
    "sensenova-token-plan": "商汤日日新",
    "intern-inkstone": "书生·端砚",
  }
  const SORTS = new Set(["soonest", "provider", "used", "expiring"])

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

  const defaults = {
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

  const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v)

  // 整数解析：无效输入退回 fallback，再 clamp 到范围
  const toInt = (value, fallback, min, max) => {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") return fallback
    const n = Number(value)
    if (!Number.isFinite(n)) return fallback
    return Math.min(max, Math.max(min, Math.trunc(n)))
  }

  // 只保留去重后的非空字符串；保持原始顺序
  const stringList = (value) => {
    if (!Array.isArray(value)) return []
    const seen = new Set()
    const out = []
    for (const item of value) {
      if (typeof item !== "string" || !item.trim()) continue
      if (seen.has(item)) continue
      seen.add(item)
      out.push(item)
    }
    return out
  }

  function normalizeUi(raw) {
    const src = isRecord(raw) ? raw : {}
    const urgentDays = toInt(src.urgentDays, defaults.urgentDays, 1, 30)
    let soonDays = toInt(src.soonDays, defaults.soonDays, 1, 90)
    if (soonDays < urgentDays) soonDays = urgentDays
    return {
      sort: typeof src.sort === "string" && SORTS.has(src.sort) ? src.sort : defaults.sort,
      platform: typeof src.platform === "string" ? src.platform.trim() : "",
      within: typeof src.within === "string" ? src.within.trim() : "",
      onlyExpiring: Boolean(src.onlyExpiring),
      onlyErrors: Boolean(src.onlyErrors),
      urgentDays,
      soonDays,
      compact: Boolean(src.compact),
      pinned: stringList(src.pinned),
      hidden: stringList(src.hidden),
      hiddenProviders: stringList(src.hiddenProviders),
    }
  }

  // 孤立代理字符会让 encodeURIComponent 抛错，降级为空串避免中断整页渲染。
  const encodePart = (x) => {
    try {
      return encodeURIComponent(String(x ?? ""))
    } catch {
      return ""
    }
  }

  const accountKey = (a) =>
    [a?.provider, a?.user, a?.alias, a?.name, a?.from].map(encodePart).join("|")

  const isPinned = (a, ui) => {
    const pinned = Array.isArray(ui?.pinned) ? ui.pinned : []
    return pinned.includes(accountKey(a))
  }

  const isHidden = (a, ui) => {
    const hidden = Array.isArray(ui?.hidden) ? ui.hidden : []
    if (hidden.includes(accountKey(a))) return true
    const hiddenProviders = Array.isArray(ui?.hiddenProviders) ? ui.hiddenProviders : []
    return typeof a?.provider === "string" && a.provider !== "" && hiddenProviders.includes(a.provider)
  }

  function thresholds(ui) {
    const u = normalizeUi(ui)
    return {
      urgentMs: u.urgentDays * DAY_MS,
      soonMs: Math.max(u.soonDays, u.urgentDays) * DAY_MS,
    }
  }

  const accountName = (a) => a?.alias || a?.user || a?.name || a?.provider || "账号"
  const providerNameOf = (a) => a?.providerName || a?.name || PROVIDER_NAMES[a?.provider] || a?.provider || "?"

  function renderLists(accounts, ui) {
    const u = normalizeUi(ui)
    const list = Array.isArray(accounts) ? accounts.filter(isRecord) : []

    // key -> 账号、provider -> 显示名，供置顶/隐藏列表展示；数据里已经没有的 key 仍然列出以便移除
    const byKey = new Map()
    const providerNames = new Map()
    for (const a of list) {
      const key = accountKey(a)
      if (!byKey.has(key)) byKey.set(key, a)
      if (typeof a.provider === "string" && a.provider && !providerNames.has(a.provider)) {
        providerNames.set(a.provider, providerNameOf(a))
      }
    }

    const platformItems = [...providerNames.entries()]
      .sort((x, y) => x[1].localeCompare(y[1], "zh-CN"))
      .map(([id, name]) => {
        const checked = !u.hiddenProviders.includes(id)
        return `<label class="check"><input type="checkbox" data-setting="provider" data-provider="${esc(id)}"${checked ? " checked" : ""}><span>${esc(name)}</span></label>`
      })
      .join("")

    const pinnedRows = u.pinned.map((key) => {
      const a = byKey.get(key)
      const name = a ? accountName(a) : key
      const platform = a ? providerNameOf(a) : ""
      return `<div class="settings-row">
        <span class="settings-name">${esc(name)}</span>
        ${platform ? `<span class="settings-sub">${esc(platform)}</span>` : ""}
        <button class="link" type="button" data-action="unpin-account" data-account="${esc(key)}">取消置顶</button>
      </div>`
    }).join("")

    const hiddenAccountRows = u.hidden.map((key) => {
      const a = byKey.get(key)
      const name = a ? accountName(a) : key
      const platform = a ? providerNameOf(a) : ""
      return `<div class="settings-row">
        <span class="settings-name">${esc(name)}</span>
        ${platform ? `<span class="settings-sub">${esc(platform)}</span>` : ""}
        <button class="link" type="button" data-action="unhide-account" data-account="${esc(key)}">恢复显示</button>
      </div>`
    }).join("")

    const hiddenProviderRows = u.hiddenProviders.map((id) => {
      const name = providerNames.get(id) || PROVIDER_NAMES[id] || id
      return `<div class="settings-row">
        <span class="settings-name">${esc(name)}</span>
        <span class="settings-sub">平台</span>
        <button class="link" type="button" data-action="unhide-provider" data-provider="${esc(id)}">恢复显示</button>
      </div>`
    }).join("")

    const group = (title, body, emptyText, bodyClass = "settings-items") => `<section class="settings-group">
      <h3 class="settings-title">${esc(title)}</h3>
      ${body ? `<div class="${bodyClass}">${body}</div>` : `<p class="settings-empty muted">${esc(emptyText)}</p>`}
    </section>`

    return [
      group("平台显示", platformItems, "当前没有可显示的平台。", "settings-checks"),
      group("已置顶", pinnedRows, "还没有置顶的账号。"),
      group("已隐藏", hiddenAccountRows + hiddenProviderRows, "没有隐藏的账号或平台。"),
    ].join("")
  }

  const byId = (id) => (typeof document !== "undefined" ? document.getElementById(id) : null)

  function syncControls(ui) {
    const u = normalizeUi(ui)
    const urgent = byId("urgent-days")
    if (urgent) urgent.value = String(u.urgentDays)
    const soon = byId("soon-days")
    if (soon) soon.value = String(u.soonDays)
    const compact = byId("compact")
    if (compact) compact.checked = u.compact
  }

  let handlers = {}
  const bound = new WeakMap()

  // 同一元素的同一事件类型只绑定一次；重复 init 仅替换 handlers
  function listen(el, type, fn) {
    if (!el || typeof el.addEventListener !== "function") return
    let types = bound.get(el)
    if (!types) {
      types = new Set()
      bound.set(el, types)
    }
    if (types.has(type)) return
    types.add(type)
    el.addEventListener(type, fn)
  }

  const currentUi = () => normalizeUi(typeof handlers.getUi === "function" ? handlers.getUi() : null)

  const notify = (patch) => {
    if (typeof handlers.updateUi === "function") handlers.updateUi(patch)
  }

  // 从事件目标向上找满足条件的元素，限制在委托根内，不依赖 closest
  function findUp(start, root, test) {
    let cur = start
    while (cur && cur !== root) {
      if (typeof cur.getAttribute === "function" && test(cur)) return cur
      cur = cur.parentNode || cur.parentElement || null
    }
    return null
  }

  function init(nextHandlers) {
    handlers = nextHandlers && typeof nextHandlers === "object" ? nextHandlers : {}

    const urgentEl = byId("urgent-days")
    listen(urgentEl, "change", () => {
      const u = currentUi()
      const urgentDays = toInt(urgentEl.value, u.urgentDays, 1, 30)
      const soonDays = Math.max(u.soonDays, urgentDays)
      notify({ urgentDays, soonDays })
      syncControls({ ...u, urgentDays, soonDays })
    })

    const soonEl = byId("soon-days")
    listen(soonEl, "change", () => {
      const u = currentUi()
      const urgentDays = u.urgentDays
      const soonDays = Math.max(toInt(soonEl.value, u.soonDays, 1, 90), urgentDays)
      notify({ urgentDays, soonDays })
      syncControls({ ...u, urgentDays, soonDays })
    })

    const compactEl = byId("compact")
    listen(compactEl, "change", () => {
      notify({ compact: !!compactEl.checked })
    })

    const lists = byId("settings-lists")
    listen(lists, "change", (event) => {
      const input = findUp(event?.target, lists, (el) => el.getAttribute("data-setting") === "provider")
      if (!input) return
      const provider = input.getAttribute("data-provider") || ""
      if (!provider) return
      const u = currentUi()
      const next = new Set(u.hiddenProviders)
      if (input.checked) next.delete(provider)
      else next.add(provider)
      notify({ hiddenProviders: [...next] })
    })

    listen(lists, "click", (event) => {
      const button = findUp(event?.target, lists, (el) => !!el.getAttribute("data-action"))
      if (!button) return
      // 列表操作会同步重渲染并替换按钮；阻止冒泡，避免 document 的“点击外部关闭”误收起面板。
      if (event && typeof event.stopPropagation === "function") event.stopPropagation()
      const action = button.getAttribute("data-action") || ""
      const u = currentUi()
      if (action === "unhide-account") {
        const key = button.getAttribute("data-account") || ""
        notify({ hidden: u.hidden.filter((x) => x !== key) })
      } else if (action === "unpin-account") {
        const key = button.getAttribute("data-account") || ""
        notify({ pinned: u.pinned.filter((x) => x !== key) })
      } else if (action === "unhide-provider") {
        const provider = button.getAttribute("data-provider") || ""
        notify({ hiddenProviders: u.hiddenProviders.filter((x) => x !== provider) })
      }
    })
  }

  QE.settings = {
    defaults,
    normalizeUi,
    accountKey,
    isHidden,
    isPinned,
    thresholds,
    renderLists,
    syncControls,
    init,
  }
})()
