# 额度到期看板（magpie-quota-expiry）

magpie 的页面插件：一个页面列出所有已登录账户的额度重置时间、剩余积分最早作废时间，以及套餐到期时间。

- 「重置」来自额度窗口的 `resetsAt`
- 「积分作废」来自额度窗口的 `runsOutAt` / `runsOut`（剩余额度里最早作废的一笔，何时作废、作废多少）
- 「套餐到期」来自账号的 `until`
- 余额窗口显示 `balance` / `balanceText`
- Trae CN 的「最近 3 条即将过期积分」直接读取 Trae 客户端的额度明细，按到期时间列出最近三条
- WorkBuddy 及其他平台在各自的账号卡中列出 3 天内到期的积分窗口，保留每个窗口，不跨平台或跨窗口合并
- 到期时间显示到秒，例如 `2026/12/16 00:00:26`

## 安装

```sh
magpie plugin add ./magpie-quota-expiry      # 文件夹就地加载
# 或发布后：magpie plugin add magpie-quota-expiry
```

在 插件 › 已安装 里打开「额度到期」，侧边栏会出现同名页面。

## 取数方式

页面运行在 magpie 的沙盒里（`sandbox="allow-scripts"`、`connect-src 'none'`），拿不到网络。所以数据由插件的宿主模块取：

1. magpie 打开页面时启动插件宿主，并通过 `MAGPIE_ADDR` 告诉它网关的 loopback 地址；
2. 宿主读取 `GET /v1/magpie/quotas`（和 `magpie quota` 同一份数据，本机访问不需要网关密钥），每分钟一次；
3. 宿主把精简后的结果写进 `page/data.js`；
4. 页面用 `<script src="data.js">` 读取，每 30 秒重新加载一次，并每秒刷新倒计时。

Trae CN 的额度卡只带最早一笔作废值。宿主会从 Magpie 的
`plugin-auth.json` 读取本机已登录的 Trae CN 账户，用同一份只读额度接口
取出逐条积分批次，按到期时间取最近 3 条。读取失败或未登录时，页面仍显示
网关给出的汇总值。

上报的只有供应商、账号名、窗口、百分比、时间与余额；不包含登录信息、密钥或请求内容。

## 要求

- magpie 正在运行（网关端口以 设置 里的网关地址为准，默认 `127.0.0.1:3425`）；
- 插件目录可写：`data.js` 由宿主写在页面自己的文件夹里。只读安装时页面会停在「正在等待额度数据」。
- 查看 Trae 的最近 3 条积分需要先在 Magpie 里登录 Trae CN。

## 开发

在沙箱里跑，不动自己的 magpie 与登录信息：

```sh
sb=$(mktemp -d)
m() { env HOME=$sb XDG_CONFIG_HOME=$sb/.config XDG_CACHE_HOME=$sb/.cache MAGPIE_ADDR=127.0.0.1:3499 magpie "$@"; }
m plugin add ./magpie-quota-expiry
m plugin --json
m quota
```

页面数据由 `page/data.js` 提供；调试页面时可以直接往里写一份
`window.__MAGPIE_QUOTA_EXPIRY__ = {…}` 再刷新。提交前把它恢复为占位内容
（`= null`），否则装的会是调试读数。

## 卸载

`magpie plugin remove magpie-quota-expiry`。插件只写了自己文件夹里的 `page/data.js`，没有改动 magpie 的配置。
