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

// magpie 的配置目录：供应商名称和图标从这里读，登录凭据不读。
// 宿主传给 server 钩子的 input.directory 是 magpie 实际使用的配置目录（含便携版），优先用它。
let hostConfigDir = ""
function magpieConfigDirs() {
  const dirs = []
  if (hostConfigDir) dirs.push(hostConfigDir)
  if (process.env.MAGPIE_CONFIG_HOME) dirs.push(process.env.MAGPIE_CONFIG_HOME)
  if (process.env.XDG_CONFIG_HOME) dirs.push(join(process.env.XDG_CONFIG_HOME, "magpie"))
  dirs.push(join(homedir(), ".config", "magpie"))
  if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, "magpie"))
  return [...new Set(dirs)]
}

async function providerInfoMap() {
  const paths = magpieConfigDirs().map((dir) => join(dir, "plugin-providers.json"))
  const providers = []
  const remember = (value, key) => {
    if (!value || typeof value !== "object") return
    const id = str(value.id).trim() || key
    if (!id) return
    providers.push({ id, name: str(value.name).trim(), icon: str(value.icon).trim() })
  }
  for (const path of paths) {
    try {
      const value = JSON.parse(await readFile(path, "utf8"))
      // 旧版是数组，新版可能是以 id 为键的对象，两种都接受。
      if (Array.isArray(value)) {
        for (const provider of value) remember(provider)
      } else if (value && typeof value === "object") {
        for (const [key, provider] of Object.entries(value)) remember(provider, key)
      }
    } catch {
      // Provider metadata is optional.
    }
  }
  const byId = new Map()
  for (const provider of providers) {
    const previous = byId.get(provider.id)
    if (!previous) {
      byId.set(provider.id, { name: provider.name, icon: provider.icon })
    } else {
      if (!previous.name && provider.name) previous.name = provider.name
      if (!previous.icon && provider.icon) previous.icon = provider.icon
    }
  }

  for (const [id, current] of byId) {
    const fallback = FALLBACK_PROVIDERS[id]
    const icon = await dataUri(current.icon, fallback) || await dataUri(fallback?.icon, fallback)
    // 配置里的名称优先；没给名称时才用内置名称，最后退回 id。
    byId.set(id, { name: current.name || str(fallback?.name) || id, icon })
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

// 时间可以是 ISO 字符串，也可以是以秒或毫秒为单位的时间戳。
function iso(v) {
  if (v === null || v === undefined || v === "") return null
  let ms
  if (typeof v === "number") {
    ms = v < 1e12 ? v * 1000 : v
  } else if (typeof v === "string") {
    const trimmed = v.trim()
    if (!trimmed) return null
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed)
      ms = n < 1e12 ? n * 1000 : n
    } else {
      ms = Date.parse(trimmed)
    }
  } else {
    return null
  }
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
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
  const resetSecs = num(w?.resetSecs)
  // 规范允许只给 resetSecs（距现在多少秒），换算成绝对时刻交给页面。
  const resetsAt = iso(w?.resetsAt) || (resetSecs !== null && resetSecs > 0 ? iso(now + resetSecs * 1000) : null)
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

async function readQuotas(base) {
  const url = base + "/v1/magpie/quotas"
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`GET /v1/magpie/quotas 返回 ${res.status}`)
  const body = await res.json()
  const list = Array.isArray(body?.data) ? body.data : []
  // 批次由 Trae / WorkBuddy 插件自己写成只展示的额度窗口，这里只读网关。
  const now = Date.now()
  return list.map((q) => slimQuota(q, now))
}

let lastAccounts = null

async function writeData(payload) {
  const body = "window.__MAGPIE_QUOTA_EXPIRY__ = " + JSON.stringify(payload) + ";\n"
  await writeFile(TEMP_FILE, body, "utf8")
  await rename(TEMP_FILE, DATA_FILE)
}

async function doRefresh() {
  let error = null
  try {
    const [accounts, providers] = await Promise.all([readQuotas(gatewayBase()), providerInfoMap()])
    lastAccounts = decorateAccounts(accounts, providers)
  } catch (e) {
    error = String(e?.message || e)
  }
  await writeData({
    generatedAt: new Date().toISOString(),
    error,
    accounts: lastAccounts,
  })
}

// 同一时间只跑一次取数；期间又被要求刷新（例如宿主刚传进配置目录）就再跑一遍。
let pendingRefresh = null
let refreshAgain = false
function refresh() {
  if (pendingRefresh) {
    refreshAgain = true
    return pendingRefresh
  }
  pendingRefresh = doRefresh().finally(() => {
    pendingRefresh = null
    if (refreshAgain) {
      refreshAgain = false
      refresh().catch((e) => console.error("quota-expiry:", e))
    }
  })
  return pendingRefresh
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
    const dir = str(input?.directory).trim()
    if (dir && dir !== hostConfigDir) {
      hostConfigDir = dir
      // 配置目录可能决定供应商名称和图标，拿到后立刻用正确目录再读一次。
      refresh().catch((e) => console.error("quota-expiry:", e))
    }
    return {}
  },
}
