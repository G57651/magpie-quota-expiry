// magpie-quota-expiry 的宿主部分：从本机网关读 /v1/magpie/quotas，
// 把到期信息写成页面可直接加载的 page/data.js。
//
// 页面在 sandbox 里运行、拿不到网络（CSP connect-src 'none'），所以数据
// 由这一侧取、写进页面自己的文件夹；页面用 <script src="data.js"> 读取。
import { randomUUID } from "node:crypto"
import { readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(HERE, "page")
const DATA_FILE = join(DATA_DIR, "data.js")
const TEMP_FILE = join(DATA_DIR, ".data.js.tmp")

// 和 magpie quota 一样：一分钟内查过的读数由网关直接给出，不会重复打厂商
const REFRESH_MS = 60_000
const REQUEST_TIMEOUT_MS = 15_000
const TRAE_USAGE_URL = "https://api.trae.cn/trae/api/v2/pay/ide_user_ent_usage"
const TRAE_APP_ID = "6eefa01c-1036-4c7e-9ca5-d891f63bfcd8"
const TRAE_CLIENT_VERSION = "0.1.69"
const TRAE_CLIENT_VERSION_CODE = "20260917"
const TRAE_DEVICE_BRAND = "ASUS TUF Gaming A15 FA507RM_FA507RM"

const str = (v) => (typeof v === "string" ? v : "")
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null)

// Trae 的信用窗口同一条 `runsOutAt` 只汇报最早一笔；客户端的用量明细里
// 还能看到最近几笔。把原始响应里的包列表压成页面要用的批次。
function traExpiringSoon(q) {
  const packs = q?.user_entitlement_pack_list
  if (!Array.isArray(packs)) return []
  const now = Date.now()
  const rows = []
  for (const p of packs) {
    const info = p?.entitlement_base_info
    const limit = num(info?.quota?.credits_limit)
    const used = num(p?.usage?.credits_amount) ?? 0
    const end = num(info?.end_time)
    if (!limit || limit < 0 || !end || end * 1000 <= now || used >= limit) continue
    rows.push({
      name: str(p?.display_desc || info?.display_desc || "Trae credits"),
      at: new Date(end * 1000).toISOString(),
      amount: Math.round((limit - used) * 100) / 100,
      unit: "credits",
    })
  }
  return rows.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 3)
}

// Magpie's Trae plugin keeps the signed-in account in plugin-auth.json. The
// gateway's quota card only carries the earliest batch, so this reads the
// same credits page as the Trae client for the three batches it lists.
function traeAuthPaths() {
  const paths = []
  if (process.env.MAGPIE_CONFIG_HOME) paths.push(join(process.env.MAGPIE_CONFIG_HOME, "plugin-auth.json"))
  if (process.env.XDG_CONFIG_HOME) paths.push(join(process.env.XDG_CONFIG_HOME, "magpie", "plugin-auth.json"))
  paths.push(join(homedir(), ".config", "magpie", "plugin-auth.json"))
  if (process.env.APPDATA) paths.push(join(process.env.APPDATA, "magpie", "plugin-auth.json"))
  return [...new Set(paths)]
}

async function readTraeAuth() {
  for (const path of traeAuthPaths()) {
    try {
      const auth = JSON.parse(await readFile(path, "utf8"))?.["trae-cn"]
      if (auth?.access) return auth
    } catch {
      // another location may hold the current Magpie config
    }
  }
  return null
}

async function readTraeExpiringSoon() {
  const auth = await readTraeAuth()
  if (!auth?.access) return []
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Cloud-IDE-JWT ${auth.access}`,
    "X-Cloudide-Token": auth.access,
    "x-ide-token": auth.access,
    "x-uid": str(auth.uid),
    "x-app-id": TRAE_APP_ID,
    "x-device-id": str(auth.deviceId),
    "x-machine-id": str(auth.machineId),
    "x-request-id": randomUUID(),
    "x-app-version": TRAE_CLIENT_VERSION,
    "x-app-version-code": TRAE_CLIENT_VERSION_CODE,
    "x-ide-version": TRAE_CLIENT_VERSION,
    "x-ide-version-code": TRAE_CLIENT_VERSION_CODE,
    "x-ide-version-type": "stable",
    "x-device-cpu": "AMD",
    "x-device-brand": TRAE_DEVICE_BRAND,
    "x-device-type": "windows",
    "x-os-version": "Windows 10",
  }
  const res = await fetch(TRAE_USAGE_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ require_usage: true, req_source: 0 }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) return []
  return traExpiringSoon(await res.json())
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
    expiringSoon: [],
  }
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
  const accounts = list.map(slimQuota)
  if (accounts.some((a) => a.provider === "trae-cn")) {
    try {
      const expiringSoon = await readTraeExpiringSoon()
      for (const a of accounts) if (a.provider === "trae-cn") a.expiringSoon = expiringSoon
    } catch (e) {
      console.error("quota-expiry: reading Trae batches:", e)
    }
  }
  return accounts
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
    lastAccounts = await readQuotas(gatewayBase())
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
