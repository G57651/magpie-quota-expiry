# 评审反馈与教训

来自 magpie-community/plugins PR #2439 的两次评审（2026-12-13、2026-12-15）。改这个插件
前先读一遍，别让同样的问题再出现。社区版的完整清单见
`packages/quota-expiry/LESSONS.md`；这里是本仓库（data.js 架构）对应的部分。

## 页面在 Magpie 里加载不出来

Magpie 把插件页面放进 `iframe sandbox="allow-scripts"`，文档是不透明源（`origin` 为
`"null"`）。页面里任何 `fetch` 带自定义头都会触发预检；不透明源里 `'self'` 也匹配不到
本机地址。本仓库的页面由宿主写 `page/data.js`、用 `<script src="data.js">` 读取，不走
`fetch`，所以不受影响——但**不要**把本仓库改成在页面里直接 `fetch` 本机服务。

## 服务信任任意 Origin、Host 校验不全

社区版的服务端已改为：Host 连端口一起校验、`Origin: null` 与自身地址之外一律 403、
HTML 不带 CORS 头、`frame-ancestors` 只列 Magpie 的宿主。本仓库没有本机服务，但宿主
（`index.mjs`）仍要记住：只请求 `MAGPIE_ADDR` 指向的网关（没有时读 `gateway.json`），
不读登录凭据、不联系供应商。

## 批次窗口与路由数据

- 供应商插件把每个积分包写成 `aside: true` 的只展示窗口，汇总窗口照旧负责路由。
- WorkBuddy 的 `packageBatches()` 封顶 3 条，并逐个包 try/catch：一个畸形容量不能让
  账号丢掉 `cycleOf` 和 `runsOutOf`；批次的追加与路由数据分开 try。
- 按「名字 + 到期时间」合并同一笔赠送。

## 版本号与合并

- 改供应商包前先看 `upstream/main` 与 npm 上的版本；rebase 后再取下一个版本号。
- rebase 时根 `README.md` 从上游取回，只加自己那一行，别用旧副本。
- 不顺手重排 `package.json` 的 `exports` 等无关格式。

## 文档与代码一致

- README 说 Trae Global 也列批次，代码就必须真的给 Global 输出（`dollarBatchWindows`）。
- 界面只有中文，`page.titles` 只有 `zh`，summary 里说明。

## 非阻塞但该做

- 单色 SVG 图标（`currentColor`）不在服务端写死白色，页面按主题上滤镜。
- 不内置 PNG 位图；图标来自 `plugin-providers.json`，缺失时用首字母轻量 SVG。
- `waiting()` 不能覆盖错误横幅；`expiringRow` 要拿到 `provider`；`eventLine` 的
  `windowLabel` 传 provider 的 id 而不是显示名。
- 网关地址：`MAGPIE_ADDR` 优先，其次 `gateway.json`，再退回默认端口；`[::]` 与
  `0.0.0.0` 归一成 `127.0.0.1`。
- 还要补的：英文界面、Magpie 自己的菜单（代替原生 `<select>`）。
