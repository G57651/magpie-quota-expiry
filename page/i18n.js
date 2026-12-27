(() => {
  const QE = (window.QE = window.QE || {})

  // 英文词典：键是界面里的中文原文，值是英文。其他模块可以用 add() 追加。
  const dictionary = {
    en: {
      // 页面与页头
      "额度到期": "Quota expiry",
      "额度到期看板": "Quota expiry board",
      "正在读取…": "Loading…",
      "刷新": "Refresh",
      "等待插件宿主…": "Waiting for plugin host…",
      "未知时间": "Unknown time",
      "更新于": "Updated",
      "更新于 {when} · {n} 个账户": "Updated {when} · {n} accounts",
      "更新于 {when} · {n} 个账户（已隐藏 {hidden} 个）": "Updated {when} · {n} accounts ({hidden} hidden)",
      "更新于 {when} · 读取失败": "Updated {when} · read failed",
      "共 {n} 个账户": "{n} accounts",
      "共 {n} 个账户（已隐藏 {hidden} 个）": "{n} accounts ({hidden} hidden)",
      "显示 {shown} / {total} 个账户": "Showing {shown} / {total} accounts",
      "显示 {shown} / {total} 个账户（已隐藏 {hidden} 个）": "Showing {shown} / {total} accounts ({hidden} hidden)",
      "其中 {n} 个 3 天内有积分作废": "{n} with credits expiring within 3 days",
      "剩 {n} {unit}": "{n} {unit} left",
      "读取失败": "Read failed",
      "读取失败：": "Read failed: ",
      "上次读取失败：": "Last read failed: ",
      "下面是上一次的读数。": "Showing the previous reading.",
      "数据已": "Data is",
      "未更新": "old",
      "页面会自动重试。": "The page retries automatically.",
      "没能从网关读到额度。": "Could not read quota from the gateway.",
      "正在等待额度数据": "Waiting for quota data",
      "插件宿主启动后会写入 page/data.js。": "The plugin host writes page/data.js once it starts.",
      "确认 magpie 的网关正在运行；页面每 30 秒会再试一次。": "Make sure the magpie gateway is running; the page retries every 30 seconds.",
      "数据读取失败": "Failed to read data",
      "没有已登录的账户": "No signed-in accounts",

      // 工具栏
      "搜索": "Search",
      "账号或供应商": "Account or provider",
      "搜索账号或供应商": "Search accounts or providers",
      "平台": "Platform",
      "全部平台": "All platforms",
      "到期": "Expiry",
      "不限时间": "Any time",
      "1 天内": "Within 1 day",
      "3 天内": "Within 3 days",
      "7 天内": "Within 7 days",
      "30 天内": "Within 30 days",
      "排序": "Sort",
      "最近到期": "Soonest",
      "供应商": "Provider",
      "已用最高": "Highest usage",
      "即将作废最多": "Most expiring",
      "只看有积分作废的账户": "Only accounts with expiring credits",
      "只看读取失败": "Only failed",
      "清除筛选": "Clear filters",
      "设置": "Settings",

      // 设置
      "告警阈值": "Alert thresholds",
      "紧急": "Urgent",
      "提醒": "Remind",
      "紧急阈值": "Urgent threshold",
      "紧急阈值（天）": "Urgent within (days)",
      "临近阈值（天）": "Soon within (days)",
      "提醒阈值": "Soon threshold",
      "提前提醒": "Early warning",
      "天内紧急": "Urgent within (days)",
      "天内提醒": "Soon within (days)",
      "紧凑模式": "Compact mode",
      "紧凑显示": "Compact display",
      "显示设置": "Display settings",
      "置顶与隐藏": "Pinned and hidden",
      "已置顶": "Pinned",
      "已隐藏": "Hidden",
      "平台显示": "Platforms shown",
      "还没有置顶的账号。": "No pinned accounts yet.",
      "没有隐藏的账号或平台。": "No hidden accounts or platforms.",
      "当前没有可显示的平台。": "No platforms to show.",
      "取消置顶": "Unpin",
      "恢复显示": "Show again",
      "置顶": "Pin",
      "隐藏": "Hide",
      "隐藏平台": "Hide platform",

      // 概览
      "账户": "Accounts",
      "最近重置": "Next reset",
      "最近作废": "Next expiry",
      "24 小时内": "Within 24h",
      "其中": "of which",
      "个账号": "accounts",
      "个有积分会作废": "have expiring credits",
      "个到期事件": "expiring events",
      "没有到期事件": "No expiry events",
      "没有会作废的积分": "No credits expiring",
      "没有已知重置时间": "No known reset time",

      // 最近到期与事件
      "最近的到期": "Upcoming",
      "积分作废": "Credits expire",
      "重置": "Reset",
      "套餐到期": "Plan expires",
      "没有已知的重置、作废或套餐到期时间。": "No known reset, expiry or plan end times.",
      "已过": "ago",
      "已过期": "Expired",
      "{d} 天 {h} 小时": "{d}d {h}h",
      "{h} 小时 {m} 分": "{h}h {m}m",
      "{m} 分 {s} 秒": "{m}m {s}s",
      "{s} 秒": "{s}s",
      "已过 {span}": "{span} ago",
      "{span}后": "in {span}",

      // 账户与额度表
      "账号": "Account",
      "窗口": "Window",
      "已用": "Used",
      "积分": "Credits",
      "余额": "Balance",
      "无限": "Unlimited",
      "不重置": "No reset",
      "见下方明细": "See details below",
      "不影响使用": "Doesn't affect usage",
      "用完可继续用积分": "Continue with credits after",
      "额度": "Quota",
      "订阅": "Subscription",
      "套餐": "Plan",
      "免费": "Free",
      "免费套餐": "Free plan",
      "个人 API 密钥": "Personal API key",
      "自动续费": "Auto-renew",
      "不续费": "No renewal",
      "这个账号没有给出额度窗口": "This account reported no quota windows",
      "额外积分": "Extra credits",
      "总积分": "Total credits",
      "预付积分": "Prepaid credits",
      "套餐积分": "Plan credits",
      "5 小时": "5 hours",
      "7 天": "7 days",
      "美元": "USD",
      "元": "CNY",
      "来自": "From",
      "套餐至": "Plan until",
      "重置后保留": "Kept after reset",

      // 到期明细
      "来源": "Source",
      "到期时间": "Expires at",
      "剩余": "Remaining",
      "状态": "Status",
      "作废": "Expiring",
      "没有已知的到期积分": "No known expiring credits",
      "3 天内到期的积分": "Credits expiring within 3 days",

      // 空态与横幅
      "没有符合筛选条件的账户。": "No accounts match the filters.",
      "个账号读取失败：": "accounts failed to read: ",
      "可勾选“只看读取失败”查看。": "Select \"Only failed\" to see them.",
      "上次读取失败：{error}。下面是上一次的读数。": "Last read failed: {error}. Showing the previous reading.",
      "{n} 个账号读取失败：{brief}。可勾选“只看读取失败”查看。": "{n} accounts failed to read: {brief}. Select \"Only failed\" to see them.",
      "数据已 {age}未更新（生成于 {gen}），插件宿主可能已停止；页面会自动重试。": "Data is {age} old (generated at {gen}); the plugin host may have stopped. The page retries automatically.",
      "{n} 分钟": "{n} min",
      "{n} 小时 {m} 分钟": "{n} h {m} min",
      "{n} 天 {m} 小时": "{n} d {m} h",
      "等 {n} 个": "and {n} more",

      // 额度节奏
      "消耗偏快": "Consuming fast",
      "消耗偏慢": "Consuming slow",
      "与时间进度相当": "On pace",
      "时间进度": "Time progress",
      "厂商刻度": "Vendor marker",
      "免费额度": "Free quota",
      "消耗偏快（比时间进度快 {n}%）": "Consuming fast ({n}% ahead of elapsed time)",
      "消耗偏慢（比时间进度慢 {n}%）": "Consuming slow ({n}% behind elapsed time)",
      "时间进度 {n}%": "Time progress {n}%",
      "厂商刻度 {n}%": "Vendor marker {n}%",

      // 到期时间线
      "未来 14 天到期时间线": "Expiry timeline (next 14 days)",
      "未来 {n} 天到期时间线": "Expiry timeline (next {n} days)",
      "清除日期筛选": "Clear date filter",
      "未来 14 天没有到期事件。": "No expiry events in the next 14 days.",
      "未来 {n} 天没有到期事件。": "No expiry events in the next {n} days.",
      "{date} {weekday}：重置 {reset} 次，作废 {expire} 次，套餐到期 {until} 次": "{date} {weekday}: {reset} resets, {expire} expiring, {until} plan ends",
      "{date} {weekday}：重置 {reset} 次，作废 {expire} 次，套餐到期 {until} 次；作废 {amounts}": "{date} {weekday}: {reset} resets, {expire} expiring, {until} plan ends; {amounts} expiring",
      "周日": "Sun",
      "周一": "Mon",
      "周二": "Tue",
      "周三": "Wed",
      "周四": "Thu",
      "周五": "Fri",
      "周六": "Sat",

      // 额外统计
      "3 天内作废": "Expiring within 3 days",
      "全部账号读取正常": "All accounts read OK",
      "没有即将作废的积分": "No credits expiring soon",
      "可勾选“只看读取失败”查看": "Select \"Only failed\" to see them.",
      "{count} 个作废事件": "{count} expiring events",
      "等 {n} 种单位": "and {n} more units",

      // 面板（功能 8）
      "没有可显示的到期事件": "No upcoming events",
    },
    zh: {},
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "PRE", "CODE", "NOSCRIPT"])
  // 记录翻译前的原文，语言切回中文时可以还原；值为 { raw, key }
  const textOriginals = new WeakMap()
  // 元素属性原文：WeakMap<Element, Map<attrName, { raw, key }>>
  const attrOriginals = new WeakMap()

  const startsZh = (value) => String(value ?? "").trim().toLowerCase().startsWith("zh") ? "zh" : "en"

  const has = (key) =>
    typeof key === "string" && key !== "" && Object.prototype.hasOwnProperty.call(dictionary.en, key)

  function lang() {
    try {
      const themeLang = window.magpie?.theme?.lang
      if (typeof themeLang === "string" && themeLang.trim()) return startsZh(themeLang)
      const docLang = typeof document !== "undefined" ? document.documentElement?.lang : ""
      if (typeof docLang === "string" && docLang.trim()) return startsZh(docLang)
      const nav = typeof navigator !== "undefined" ? navigator.language : ""
      if (typeof nav === "string" && nav.trim()) return startsZh(nav)
    } catch {
      // 读不到环境时退回中文
    }
    return "zh"
  }

  function formatParams(text, params) {
    if (params === null || params === undefined) return text
    if (typeof params !== "object") return text.replace(/\{n\}/g, String(params))
    return text.replace(/\{(\w+)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match)
  }

  function t(text, params) {
    const key = String(text ?? "")
    if (!key) return key
    try {
      const out = lang() === "zh" ? key : (has(key) ? dictionary.en[key] : key)
      return formatParams(out, params)
    } catch {
      return key
    }
  }

  function add(entries) {
    try {
      if (entries && typeof entries === "object" && !Array.isArray(entries)) {
        for (const [key, value] of Object.entries(entries)) {
          if (typeof key === "string" && key && typeof value === "string") dictionary.en[key] = value
        }
      }
    } catch {
      // 追加失败不影响已有词典
    }
    return dictionary.en
  }

  // 节点是否位于不应翻译的容器内（脚本、样式、输入框、代码、.no-i18n）
  function isSkipped(node) {
    let el = node && node.nodeType === 1 ? node : node && (node.parentElement || node.parentNode)
    while (el) {
      try {
        if (el.nodeType === 1) {
          const tag = String(el.tagName || "").toUpperCase()
          if (SKIP_TAGS.has(tag)) return true
          if (el.classList && typeof el.classList.contains === "function" && el.classList.contains("no-i18n")) return true
        }
      } catch {
        // 单个节点异常时继续向上检查
      }
      const parent = el.parentElement || el.parentNode
      el = parent && parent !== el ? parent : null
    }
    return false
  }

  function translateTextNode(node) {
    try {
      if (!node || node.nodeType !== 3) return
      if (isSkipped(node)) return
      const raw = node.nodeValue
      if (typeof raw !== "string") return
      const trimmed = raw.trim()
      if (!trimmed) return

      if (lang() === "zh") {
        const saved = textOriginals.get(node)
        if (!saved) return
        textOriginals.delete(node)
        if (has(saved.key) && raw.trim() === dictionary.en[saved.key]) {
          node.nodeValue = saved.raw
        }
        return
      }

      if (!has(trimmed)) return
      const translated = dictionary.en[trimmed]
      if (typeof translated !== "string" || translated === trimmed) return
      const at = raw.indexOf(trimmed)
      if (at < 0) return
      const next = raw.slice(0, at) + translated + raw.slice(at + trimmed.length)
      if (next === raw) return
      const saved = textOriginals.get(node)
      // 只有当前值不是上次翻译结果时才更新原文，避免把英文当成原文保存
      if (!saved || trimmed !== (has(saved.key) ? dictionary.en[saved.key] : "")) {
        textOriginals.set(node, { raw, key: trimmed })
      }
      node.nodeValue = next
    } catch {
      // 翻译失败时保留原文
    }
  }

  function translateDataI18n(el) {
    try {
      if (typeof el.getAttribute !== "function") return
      const attr = el.getAttribute("data-i18n")
      if (attr === null || attr === undefined) return
      const key = String(attr).trim() || String(el.textContent || "").trim()
      if (!key) return
      const saved = textOriginals.get(el)

      if (lang() === "zh") {
        if (!saved) return
        textOriginals.delete(el)
        if (has(saved.key) && String(el.textContent || "").trim() === dictionary.en[saved.key]) {
          if (typeof el.childElementCount === "number" && el.childElementCount > 0) return
          el.textContent = saved.raw
        }
        return
      }

      if (!has(key)) return
      // 有子元素时不覆盖结构，交给文本节点遍历逐段翻译
      if (typeof el.childElementCount === "number" && el.childElementCount > 0) return
      const translated = dictionary.en[key]
      const current = String(el.textContent || "")
      if (current.trim() === translated) return
      if (!saved || current.trim() !== (has(saved.key) ? dictionary.en[saved.key] : "")) {
        textOriginals.set(el, { raw: current, key })
      }
      el.textContent = translated
    } catch {
      // 忽略单个节点异常
    }
  }

  function translateAttrKey(el, name, key) {
    try {
      const k = String(key ?? "").trim()
      if (!k || !has(k)) return
      const translated = dictionary.en[k]
      if (typeof translated !== "string") return
      if (typeof el.getAttribute !== "function" || typeof el.setAttribute !== "function") return
      const raw = el.getAttribute(name)
      const store = attrOriginals.get(el) || new Map()
      const saved = store.get(name)

      if (lang() === "zh") {
        if (saved && saved.key === k && raw === translated) {
          if (saved.raw === null) {
            if (typeof el.removeAttribute === "function") el.removeAttribute(name)
          } else {
            el.setAttribute(name, saved.raw)
          }
          store.delete(name)
          if (!store.size) attrOriginals.delete(el)
        }
        return
      }

      if (raw === translated) return
      if (!saved || saved.key !== k || raw !== (has(saved.key) ? dictionary.en[saved.key] : null)) {
        store.set(name, { raw: typeof raw === "string" ? raw : null, key: k })
        attrOriginals.set(el, store)
      }
      el.setAttribute(name, translated)
    } catch {
      // 属性翻译失败时保留原文
    }
  }

  function translatePlainAttr(el, name) {
    try {
      if (typeof el.getAttribute !== "function") return
      const raw = el.getAttribute(name)
      if (typeof raw !== "string" || !raw.trim()) return
      const trimmed = raw.trim()
      const store = attrOriginals.get(el)
      const saved = store ? store.get(name) : null
      const key = saved && has(saved.key) && raw === dictionary.en[saved.key] ? saved.key : trimmed
      translateAttrKey(el, name, key)
    } catch {
      // 忽略
    }
  }

  function translateElement(el) {
    try {
      if (!el || el.nodeType !== 1) return
      if (typeof el.getAttribute !== "function") return
      translateDataI18n(el)
      const dataTitle = el.getAttribute("data-i18n-title")
      if (dataTitle !== null && dataTitle !== undefined && String(dataTitle).trim()) {
        translateAttrKey(el, "title", String(dataTitle))
      } else {
        translatePlainAttr(el, "title")
      }
      translatePlainAttr(el, "placeholder")
    } catch {
      // 忽略
    }
  }

  function walk(node) {
    try {
      if (!node) return
      if (node.nodeType === 3) {
        translateTextNode(node)
        return
      }
      if (node.nodeType === 9) {
        if (node.documentElement) walk(node.documentElement)
        return
      }
      if (node.nodeType !== 1 && node.nodeType !== 11) return
      if (node.nodeType === 1) {
        if (isSkipped(node)) return
        translateElement(node)
      }
      let child = node.firstChild
      while (child) {
        const next = child.nextSibling
        walk(child)
        child = next
      }
    } catch {
      // 单个子树失败不影响整页
    }
  }

  function translateDom(root) {
    try {
      const target = root || (typeof document !== "undefined" ? document : null)
      if (!target) return
      const current = lang()
      walk(target)
      const docEl = typeof document !== "undefined" ? document.documentElement : null
      if (docEl) {
        const nextLang = current === "en" ? "en" : "zh-CN"
        if (docEl.lang !== nextLang) docEl.lang = nextLang
      }
    } catch {
      // 静默失败，页面保持原样
    }
  }

  let observer = null
  let activeRoot = null
  let themeBound = false
  let pending = null
  let scheduled = false

  function disconnectObserver() {
    if (observer) {
      try {
        observer.disconnect()
      } catch {
        // 忽略
      }
      observer = null
    }
  }

  function processPending() {
    scheduled = false
    const nodes = pending
    pending = null
    if (!nodes || !nodes.size) return
    if (lang() !== "en") return
    for (const node of nodes) {
      try {
        if (!node) continue
        if (node.isConnected === false) continue
        walk(node)
      } catch {
        // 忽略单个节点
      }
    }
  }

  function enqueue(node) {
    if (!node) return
    if (!pending) pending = new Set()
    pending.add(node)
    if (scheduled) return
    scheduled = true
    try {
      if (typeof queueMicrotask === "function") queueMicrotask(processPending)
      else Promise.resolve().then(processPending).catch(() => {})
    } catch {
      scheduled = false
    }
  }

  function startObserver(root) {
    disconnectObserver()
    if (typeof MutationObserver !== "function" || !root) return
    const target = root.nodeType === 9 ? root.documentElement : root
    if (!target || typeof target.nodeType !== "number" || target.nodeType === 3) return
    try {
      observer = new MutationObserver((mutations) => {
        try {
          if (lang() !== "en") return
          for (const m of mutations) {
            if (!m) continue
            if (m.type === "characterData") {
              enqueue(m.target)
            } else if (m.type === "childList" && m.addedNodes) {
              for (const n of m.addedNodes) enqueue(n)
            }
          }
        } catch {
          // 忽略
        }
      })
      observer.observe(target, { childList: true, characterData: true, subtree: true })
    } catch {
      observer = null
    }
  }

  function init(options) {
    const opts = options && typeof options === "object" ? options : {}
    const observe = opts.observe !== false
    const stop = () => {
      disconnectObserver()
      pending = null
      scheduled = false
    }
    try {
      const target = opts.root || (typeof document !== "undefined" ? document : null)
      activeRoot = target
      if (!themeBound) {
        try {
          const magpie = window.magpie
          if (magpie && typeof magpie.onTheme === "function") {
            magpie.onTheme(() => {
              try {
                translateDom(activeRoot || document)
              } catch {
                // 忽略
              }
            })
            themeBound = true
          }
        } catch {
          // 没有 bridge 时也能运行
        }
      }
      try {
        translateDom(target)
      } catch {
        // 忽略
      }
      if (observe) startObserver(target)
    } catch {
      // 任何异常都静默，不破坏页面
    }
    return { stop }
  }

  QE.i18n = { lang, t, dictionary, translateDom, init, add }
})()
