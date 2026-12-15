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
function magpieConfigDirs() {
  const dirs = []
  if (process.env.MAGPIE_CONFIG_HOME) dirs.push(process.env.MAGPIE_CONFIG_HOME)
  if (process.env.XDG_CONFIG_HOME) dirs.push(join(process.env.XDG_CONFIG_HOME, "magpie"))
  dirs.push(join(homedir(), ".config", "magpie"))
  if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, "magpie"))
  return [...new Set(dirs)]
}

async function providerInfoMap() {
  const paths = magpieConfigDirs().map((dir) => join(dir, "plugin-providers.json"))
  const providers = []
  for (const path of paths) {
    try {
      const value = JSON.parse(await readFile(path, "utf8"))
      if (Array.isArray(value)) providers.push(...value)
    } catch {
      // Provider metadata is optional.
    }
  }
  const byId = new Map()
  for (const provider of providers) {
    if (!provider?.id || byId.has(provider.id)) continue
    byId.set(provider.id, {
      name: str(provider.name) || str(provider.id),
      icon: str(provider.icon),
    })
  }

  for (const [id, current] of byId) {
    const fallback = FALLBACK_PROVIDERS[id]
    const icon = await dataUri(current.icon, fallback) || await dataUri(fallback?.icon, fallback)
    byId.set(id, { name: str(fallback?.name) || current.name, icon })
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

function iso(v) {
  if (!v) return null
  const d = new Date(v)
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

function slimWindow(w) {
  return {
    name: str(w?.name),
    used: num(w?.used),
    remaining: num(w?.remaining),
    resetsAt: iso(w?.resetsAt),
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
    free: w?.free === true,
  }
}

// 只留下页面要用的字段：不把整份报告（含请求、计费细节）交给页面。
function slimQuota(q) {
  return {
    provider: str(q?.provider),
    name: str(q?.name),
    kind: str(q?.kind),
    plan: str(q?.plan),
    user: str(q?.user),
    alias: str(q?.alias),
    seat: str(q?.seat),
    from: str(q?.from),
    until: iso(q?.until),
    renew: str(q?.renew),
    readAt: iso(q?.readAt || q?.asOf),
    error: str(q?.error || q?.readError),
    windows: Array.isArray(q?.windows) ? q.windows.map(slimWindow) : [],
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
  return list.map(slimQuota)
}

let lastAccounts = null

async function writeData(payload) {
  const body = "window.__MAGPIE_QUOTA_EXPIRY__ = " + JSON.stringify(payload) + ";\n"
  await writeFile(TEMP_FILE, body, "utf8")
  await rename(TEMP_FILE, DATA_FILE)
}

async function refresh() {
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

// 页面被打开时 magpie 会启动插件宿主；模块加载即开始取数。
refresh().catch((e) => console.error("quota-expiry:", e))
setInterval(() => {
  refresh().catch((e) => console.error("quota-expiry:", e))
}, REFRESH_MS)

// 页面附属的宿主模块，没有要登录的供应商；导出空钩子即可。
export default {
  id: "quota-expiry",
  server: async () => ({}),
}
