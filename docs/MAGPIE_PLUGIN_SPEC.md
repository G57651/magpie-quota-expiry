# Magpie 插件开发速查

来源：<https://usemagpie.ai/docs/zh/plugins>（2026-12-13 蒸馏）。
修改本项目前先读本文件；只有这里没有覆盖的问题，才去查官方全文。

完整版蒸馏：`docs/MAGPIE_PLUGIN_SPEC_FULL.md`。两者冲突时以完整版为准；本简版只用于快速定位，完整版用于按标题补查细节，不要默认通读。

## 包结构

- 插件可以是 npm 包、Git 仓库或本地文件夹，`package.json` 必须在根目录。
- 入口按以下顺序查找：`exports["./server"]` → `main` → `exports["."]`；都没有时找 `index.ts`、`index.tsx`、`index.js`、`index.mjs`、`index.cjs`。
- 推荐写 `export default { id, server }`。`server` 是一个
  `async (input, options) => hooks` 函数。
- `hooks` 可包含 `config`、`auth`、`provider`、`chat.headers`。
- 入口文件不要导出普通辅助函数，否则会被 Magpie 当插件调用；测试接口放进
  `export const _internal = { ... }`。
- GitHub/文件夹安装只加载仓库中已提交的文件，不能依赖安装时才构建的 `dist`。
- 可以使用 npm 依赖，但 Magpie 不运行安装脚本。
- 只提供 `page`、没有服务端入口的包不会启动插件宿主；本项目需要宿主定时取数，因此保留
  `main` 和 `server`。

## package.json 清单

建议至少包含：

```json
{
  "name": "magpie-quota-expiry",
  "version": "0.1.12",
  "description": "…",
  "type": "module",
  "main": "./index.mjs",
  "files": ["index.mjs", "page", "assets", "README.md"],
  "license": "MIT",
  "magpie": {
    "name": "额度到期看板",
    "summary": { "en": "…", "zh": "…" },
    "page": {
      "title": "额度到期",
      "titles": { "en": "Quota expiry" },
      "file": "page/index.html",
      "icon": "page/icon.svg"
    },
    "permissions": []
  }
}
```

约束：

- `magpie.name` 最多 80 字节。
- `magpie.summary` 每种语言最多 300 字节。
- `magpie.icon` 是插件卡片/无供应商图标时的图标，只能是 `https://…` 或
  `data:image/…`，最大 1 MB；它不是页面图标。
- `magpie.page.file`、`page.icon` 是包内路径。
- `magpie.permissions` 只影响页面能调用的 `magpie.read()`；不使用读取 API 时写
  `[]` 最清楚。
- 页面标题按 `page.titles` / `page.title` 显示。
- `files` 必须覆盖所有运行时需要的文件。

## 页面沙盒与 CSP

页面运行在 `sandbox="allow-scripts"` 的独立 origin 中：

- 不能访问父窗口、Magpie cookie 或窗口存储。
- `connect-src 'none'`：页面不能 `fetch`、WebSocket、Beacon、表单或 iframe。
- 脚本必须是文件：`<script src="…">`；不能内联脚本。
- 内联样式和 `data:` 图片允许。
- 页面只应引用与 `page.file` 同目录下的文件；`../assets/…`、绝对路径和外部链接不会被提供。
- 桥接脚本固定写 `<script src="_magpie/bridge.js"></script>`。
- 页面要等待 `magpie.ready`，并使用 `--magpie-*` CSS 变量适配主题。
- `magpie.read(name)` 只能读 `magpie.permissions` 声明过的内容
  （`usage:summary`、`providers:list`）；没有读取需求就不要调用。
- 页面能看到的全部内容都应当视为公开，不得放登录凭据、token、请求正文。

本项目使用宿主生成 `page/data.js` 的方式，绕开页面不能联网的限制：

1. 宿主从 `MAGPIE_ADDR` 指向的网关读取额度数据。
2. 宿主把精简后的数据写入 `page/data.js`。
3. 页面通过页面目录内的 `<script src="data.js">` 读取。

这符合 CSP；不要改回页面直接请求网关或远程图标。

## 供应商图标

- Magpie 的 `plugin-providers.json` 可能给出 `data:image/…` 或 `https://…`。
- 页面不能拉取远程图片；宿主必须把图标转换为页面可用的
  `data:image/…`，或使用包内兜底图标。
- 页面不能引用 `../assets/*`，即使文件存在于包内也不会被提供。
- 图标作为 `providerIcon` 字段写入 `page/data.js`，页面只渲染这个 data URI。
- 图片建议控制在约 2 MB 内；配置中的远程 URL 无法转换时，使用内置兜底。
- Trae 使用白色品牌图标时，宿主在读入 SVG 后把 `currentColor` 替换为
  `#ffffff` 再编码。
- 不要用页面 `<img src="../...">` 或远程 URL 作为最终方案。

## 插件宿主与数据

- 宿主可以用 Node/Bun API、`fetch` 和文件系统；页面没有这些能力。
- 网关地址通过 `MAGPIE_ADDR` 获取，不能写死端口。
- 请求网关时设置超时；不要将 token 或请求正文写进页面数据或日志。
- 写入 `page/data.js` 时先写临时文件再 `rename`，避免页面读到半截 JSON。
- 从第三方插件复用内部函数时，只使用其公开的 `_internal` 对象，并捕获加载失败。
- 宿主读取登录态只用于请求所需请求头；页面只接收展示字段。
- 数据文件应保留占位内容（如 `window.__MAGPIE_QUOTA_EXPIRY__ = null`），不要把
  本机真实读数提交到 Git。

## 安全与渲染

- 所有来自网关、账号或供应商的文字在进入 `innerHTML` 前必须转义。
- 只允许把代码自行构造的、可信的 HTML 片段直接插入。
- 不要记录凭证、请求体或完整登录信息。
- 页面错误应在页面内可见；不要把异常静默吞掉。
- 若页面需要长期保存布局，写入 Magpie 配置目录，不要把用户状态写进插件包目录。

## 本项目修改清单

改代码后至少检查：

```sh
node --check index.mjs
node --check page/app.js
find page -maxdepth 1 -type f -print
rg -n 'https?://|fetch\\(|WebSocket|<script(?![^>]*src)' page --pcre2
npm pack --dry-run
```

还要确认：

- `page/index.html` 只引用 `style.css`、`data.js`、`app.js` 和
  `_magpie/bridge.js`。
- `page/data.js` 在 Git 中是占位值，安装后由宿主生成。
- `package.json` 版本已更新，`files` 包含新增资源。
- 安装后的 `page/data.js` 中所有需要的供应商都有 `data:image/` 图标。
- 更新后运行 `magpie plugin update`，再打开页面验证真实渲染。

