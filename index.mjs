// magpie-quota-expiry 的宿主部分：从本机网关读 /v1/magpie/quotas，
// 把到期信息写成页面可直接加载的 page/data.js。
//
// 页面在 sandbox 里运行、拿不到网络（CSP connect-src 'none'），所以数据
// 由这一侧取、写进页面自己的文件夹；页面用 <script src="data.js"> 读取。
import { readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, sep } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(HERE, "page")
const DATA_FILE = join(DATA_DIR, "data.js")
const TEMP_FILE = join(DATA_DIR, ".data.js.tmp")

// 和 magpie quota 一样：一分钟内查过的读数由网关直接给出，不会重复打厂商。
// 页面上的「刷新」会重新读网关；网关自身仍可能给出一分钟内的读数。
const REFRESH_MS = 60_000
const REQUEST_TIMEOUT_MS = 15_000

const FALLBACK_PROVIDERS = {
  "trae-cn": { name: "Trae CN", icon: "assets/trae.svg", whiteIcon: true },
  "trae-global": { name: "Trae Global", icon: "assets/trae.svg", whiteIcon: true },
  "workbuddy": { name: "WorkBuddy", icon: "assets/workbuddy.png" },
  "workbuddy-ai": { name: "WorkBuddy AI", icon: "assets/workbuddy.png" },
  "sensenova-token-plan": { name: "商汤日日新", icon: "assets/sensenova.png" },
  "agnes": { name: "Agnes", icon: "assets/agnes.png" },
  "agnes-cn": { name: "Agnes 中国站", icon: "assets/agnes.png" },
}

const str = (v) => (typeof v === "string" ? v : "")
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null)

// server 钩子传入的 Magpie 配置目录；有它时优先于环境变量和默认目录。
let hostConfigDir = ""

// magpie 的配置目录：供应商名称和图标从这里读，登录凭据不读。
function magpieConfigDirs() {
  const dirs = []
  if (hostConfigDir) dirs.push(hostConfigDir)
  if (process.env.MAGPIE_CONFIG_HOME) dirs.push(process.env.MAGPIE_CONFIG_HOME)
  if (process.env.XDG_CONFIG_HOME) dirs.push(join(process.env.XDG_CONFIG_HOME, "magpie"))
  dirs.push(join(homedir(), ".config", "magpie"))
  if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, "magpie"))
  return [...new Set(dirs)]
}

function providerEntries(value) {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== "object") return []
  // plugin-providers.json 也允许写成 { "<id>": { name, icon } } 的对象形式。
  return Object.entries(value).map(([id, item]) => {
    if (typeof item === "string") return { id, name: item }
    if (item && typeof item === "object") return { ...item, id: str(item.id) || id }
    return { id }
  })
}

async function providerInfoMap() {
  const paths = magpieConfigDirs().map((dir) => join(dir, "plugin-providers.json"))
  const byId = new Map()
  for (const path of paths) {
    try {
      const value = JSON.parse(await readFile(path, "utf8"))
      for (const provider of providerEntries(value)) {
        if (!provider || typeof provider !== "object") continue
        const id = str(provider.id).trim()
        if (!id) continue
        const name = str(provider.name).trim()
        const icon = str(provider.icon).trim()
        const current = byId.get(id) || { name: "", icon: "" }
        // 先读到的非空字段优先，缺失的再由后续配置补全。
        if (!current.name && name) current.name = name
        if (!current.icon && icon) current.icon = icon
        byId.set(id, current)
      }
    } catch {
      // Provider metadata is optional.
    }
  }

  for (const [id, current] of byId) {
    const fallback = FALLBACK_PROVIDERS[id]
    // 配置里的 name 优先，没有再退回内置名称，最后才是 id。
    const name = current.name || str(fallback?.name) || id
    const icon = await dataUri(current.icon, fallback) || await dataUri(fallback?.icon, fallback)
    byId.set(id, { name, icon })
  }
  for (const [id, fallback] of Object.entries(FALLBACK_PROVIDERS)) {
    if (byId.has(id)) continue
    byId.set(id, { name: str(fallback.name), icon: await dataUri(fallback.icon, fallback) })
  }
  return byId
}

const ICON_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
}

const DATA_URI_LIMIT = 2 * 1024 * 1024

function normalizeIconPath(value) {
  if (!value || !value.startsWith("assets/")) return ""
  const path = join(HERE, value)
  return path.startsWith(join(HERE, "assets") + sep) ? path : ""
}

async function dataUri(value, options = {}) {
  if (!value) return ""
  if (value.startsWith("data:image/")) {
    return value.length <= DATA_URI_LIMIT ? value : ""
  }
  // 远程 https 图标无法在页面使用，直接跳过并使用内置兜底。
  const path = normalizeIconPath(value)
  if (!path) return ""
  const ext = path.slice(path.lastIndexOf(".")).toLowerCase()
  const mime = ICON_MIME[ext]
  if (!mime) return ""
  try {
    const bytes = await readFile(path)
    if (ext === ".svg" && options.whiteIcon) {
      const svg = bytes.toString("utf8").replace(/currentColor/g, "#ffffff")
      const base64 = Buffer.from(svg).toString("base64")
      return base64.length <= DATA_URI_LIMIT ? `data:${mime};base64,${base64}` : ""
    }
    const base64 = bytes.toString("base64")
    return base64.length <= DATA_URI_LIMIT ? `data:${mime};base64,${base64}` : ""
  } catch {
    return ""
  }
}

function iso(v) {
  if (v instanceof Date) {
    const t = v.getTime()
    return Number.isNaN(t) ? null : v.toISOString()
  }
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v === 0) return null
    const ms = Math.abs(v) < 1e12 ? v * 1000 : v
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  if (typeof v === "string") {
    const text = v.trim()
    if (!text) return null
    // 纯数字字符串按秒/毫秒时间戳处理；否则按 ISO 等日期字符串解析。
    if (/^-?\d+(?:\.\d+)?$/.test(text)) {
      const n = Number(text)
      if (!Number.isFinite(n) || n === 0) return null
      const ms = Math.abs(n) < 1e12 ? n * 1000 : n
      const d = new Date(ms)
      return Number.isNaN(d.getTime()) ? null : d.toISOString()
    }
    const d = new Date(text)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  return null
}

// magpie 通过 MAGPIE_ADDR 告诉插件宿主网关的 loopback 地址
// （hostEnv/hostAddr），没给时退回默认端口。
function gatewayBase() {
  const addr = (process.env.MAGPIE_ADDR || "").trim()
  if (/^https?:\/\//.test(addr)) return addr.replace(/\/+$/, "")
  const hostPort = (addr || "127.0.0.1:3425").replace(/^0\.0\.0\.0:/, "127.0.0.1:")
  return "http://" + hostPort
}

function slimWindow(w, now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number.isFinite(now) ? now : Date.now()
  const resetSecs = num(w?.resetSecs)
  const resetsAt = iso(w?.resetsAt)
    || (resetSecs !== null && resetSecs > 0 ? iso(nowMs + resetSecs * 1000) : null)
  return {
    name: str(w?.name),
    used: num(w?.used),
    resetsAt,
    runsOutAt: iso(w?.runsOutAt),
    runsOut: num(w?.runsOut),
    outlasts: num(w?.outlasts),
    balance: num(w?.balance),
    balanceText: str(w?.balanceText),
    unit: str(w?.unit),
    display: str(w?.display),
    amount: num(w?.amount),
    limit: num(w?.limit),
    unlimited: w?.unlimited === true,
    text: w?.text === true,
    aside: w?.aside === true,
    credits: w?.credits === true,
    span: num(w?.span),
    marker: num(w?.marker),
    free: w?.free === true,
  }
}

// 只留下页面要用的字段：不把整份报告（含请求、计费细节）交给页面。
function slimQuota(q, now = Date.now()) {
  return {
    provider: str(q?.provider),
    name: str(q?.name),
    kind: str(q?.kind),
    plan: str(q?.plan),
    user: str(q?.user),
    alias: str(q?.alias),
    from: str(q?.from),
    until: iso(q?.until),
    renew: str(q?.renew),
    error: str(q?.error || q?.readError),
    signIn: str(q?.signIn),
    status: str(q?.status),
    windows: Array.isArray(q?.windows) ? q.windows.map((w) => slimWindow(w, now)) : [],
  }
}

function decorateAccounts(accounts, providers) {
  for (const account of accounts) {
    const info = providers.get(account.provider)
    if (!info) continue
    if (info.name) account.providerName = info.name
    if (info.icon) account.providerIcon = info.icon
  }
  return accounts
}

async function readQuotas(base, now = Date.now()) {
  const url = base + "/v1/magpie/quotas"
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`GET /v1/magpie/quotas 返回 ${res.status}`)
  const body = await res.json()
  const list = Array.isArray(body?.data) ? body.data : []
  // 批次由 Trae / WorkBuddy 插件自己写成只展示的额度窗口，这里只读网关。
  return list.map((q) => slimQuota(q, now))
}

let lastAccounts = null

async function seedLastAccounts() {
  try {
    const text = await readFile(DATA_FILE, "utf8")
    const match = text.match(/window\.__MAGPIE_QUOTA_EXPIRY__\s*=\s*([\s\S]*);\s*$/)
    if (!match) return
    const payload = JSON.parse(match[1])
    if (Array.isArray(payload?.accounts)) lastAccounts = payload.accounts
  } catch {
    // 没有可复用的旧数据时静默忽略。
  }
}

async function writeData(payload) {
  const body = "window.__MAGPIE_QUOTA_EXPIRY__ = " + JSON.stringify(payload) + ";\n"
  await writeFile(TEMP_FILE, body, "utf8")
  await rename(TEMP_FILE, DATA_FILE)
}

async function doRefresh() {
  if (lastAccounts === null) await seedLastAccounts()
  const now = Date.now()
  let error = null
  let fresh = null
  try {
    const [accounts, providers] = await Promise.all([readQuotas(gatewayBase(), now), providerInfoMap()])
    fresh = decorateAccounts(accounts, providers)
  } catch (e) {
    error = String(e?.message || e)
  }
  if (fresh) {
    lastAccounts = fresh
  }
  await writeData({
    generatedAt: new Date().toISOString(),
    error,
    accounts: lastAccounts,
  })
}

// 同一时间只跑一次取数；期间再次触发时排队，当前结束后再跑一遍。
let refreshRunning = false
let refreshQueued = false
const refreshWaiters = []

async function runRefreshLoop() {
  try {
    do {
      refreshQueued = false
      try {
        await doRefresh()
      } catch (e) {
        console.error("quota-expiry:", e)
      }
    } while (refreshQueued)
  } finally {
    refreshRunning = false
    const waiters = refreshWaiters.splice(0)
    for (const done of waiters) done()
  }
}

function refresh() {
  return new Promise((resolve) => {
    refreshWaiters.push(resolve)
    if (refreshRunning) {
      refreshQueued = true
      return
    }
    refreshRunning = true
    runRefreshLoop().catch((e) => console.error("quota-expiry:", e))
  })
}

// 页面被打开时 magpie 会启动插件宿主；模块加载即开始取数。
refresh().catch((e) => console.error("quota-expiry:", e))
setInterval(() => {
  refresh().catch((e) => console.error("quota-expiry:", e))
}, REFRESH_MS)

// 页面附属的宿主模块，没有要登录的供应商；导出空钩子即可。
export default {
  id: "quota-expiry",
  server: async (input) => {
    // 宿主重载/测试时可以传入配置目录；每次调用都刷新一次。
    const dir = str(input?.directory).trim()
    if (dir) hostConfigDir = dir
    refresh().catch((e) => console.error("quota-expiry:", e))
    return {}
  },
}

// 供测试使用的内部接口（不在入口导出普通函数）。
export const _internal = {
  providerInfoMap,
  magpieConfigDirs,
  iso,
  slimWindow,
  slimQuota,
  readQuotas,
  refresh,
}
