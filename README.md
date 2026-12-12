# 额度到期看板

一个 Magpie 页面插件，用来集中查看所有已登录账户的额度重置、积分作废和套餐到期时间。

页面会按账户整理 Magpie 中的额度信息，重点标出即将作废的积分，并显示精确到秒的到期时间。

## 功能

### 额度总览

- 按账户展示额度窗口、已用比例、重置时间、积分作废时间和余额。
- 展示最近重置、最近作废和未来 24 小时内的到期事件。
- 倒计时按紧急程度着色，并精确显示到年月日、时分秒。
- 支持按最近到期、供应商或已用比例排序。
- 支持筛选出存在积分作废时间的账户。

### 到期明细

- 3 天内到期的积分全部展开；3 天之后最多再显示最近 3 条。
- 每个平台的积分分别显示在各自账户卡中，不跨平台或跨窗口合并。
- WorkBuddy 的即将过期积分会显示来源渠道、剩余数量和精确到期时间。
- WorkBuddy 的 `Credits`、`Extra credits`、`Total credits` 分别显示为「套餐积分」「额外积分」「总积分」。
- Trae CN 优先显示 3 天内到期的积分批次；3 天内没有时，显示最近 3 条批次。
- 其他平台按额度窗口显示对应的重置、作废和保留时间。

### 供应商显示

- 优先使用 Magpie 配置中的供应商名称和图标。
- 页面只接受宿主转换后的 `data:image/...` 图标，不加载远程图片。
- 内置兜底图标覆盖 Trae CN、Trae Global、WorkBuddy、WorkBuddy AI、商汤日日新、Agnes 和 Agnes 中国站。

## 安装

```sh
magpie plugin add github:G57651/magpie-quota-expiry
```

安装完成后，在 Magpie 的「插件 › 已安装」中打开「额度到期」页面。

更新插件：

```sh
magpie plugin update
```

## 使用

1. 先在 Magpie 中登录需要查看的平台。
2. 打开「额度到期」页面，等待插件宿主写入最新数据。
3. 使用页面顶部的排序和筛选控件查看需要关注的账户。
4. 点击「刷新」可立即重新读取数据；页面倒计时每秒更新。

## 数据来源与隐私

| 数据 | 来源 |
| --- | --- |
| 账户、额度窗口、重置和余额 | Magpie 网关的 `/v1/magpie/quotas` |
| Trae CN 积分批次 | 本机已登录的 Trae CN 账户 |
| WorkBuddy 积分批次 | 已安装的 Magpie WorkBuddy 登录插件 |
| 供应商名称和图标 | Magpie 的 `plugin-providers.json`，缺失时使用内置图标 |

- 宿主读取本机现有登录态，仅用于请求对应供应商的额度明细。
- 登录凭据不会写入页面、日志或发送到与功能无关的位置。
- 页面在 Magpie 沙盒中运行，不联网，也不使用 `magpie.read()`。
- 页面只展示供应商、账号名、套餐信息、额度窗口、使用比例、时间和余额。
- 页面数据由宿主写入同目录的 `page/data.js`；该文件是运行时数据，Git 仓库保留为空值占位。

## 要求

- Magpie 正在运行。
- 插件目录可写，用于更新 `page/data.js`。
- 查看 Trae CN 或 WorkBuddy 明细前，需要先在 Magpie 中登录对应平台。

## 项目结构

```text
.
├── index.mjs                 # 插件宿主：读取额度、处理图标、写入页面数据
├── page/
│   ├── index.html            # 页面入口
│   ├── app.js                # 页面渲染
│   ├── style.css             # 页面样式
│   ├── icon.svg              # 页面图标
│   └── data.js               # 运行时数据占位
├── assets/                   # 内置供应商图标
└── docs/
    ├── MAGPIE_PLUGIN_SPEC.md       # 开发规范速查
    └── MAGPIE_PLUGIN_SPEC_FULL.md  # 完整规范
```

## 开发

修改代码前先阅读 `docs/MAGPIE_PLUGIN_SPEC.md`。两者冲突时，以 `docs/MAGPIE_PLUGIN_SPEC_FULL.md` 为准。

基础检查：

```sh
node --check index.mjs
node --check page/app.js
npm pack --dry-run
```

页面必须遵守 Magpie 沙盒与 CSP：

- 只引用 `page/` 内的脚本和样式文件。
- 不使用内联脚本。
- 不在页面中发起网络请求。
- 不把远程 URL 直接作为图片地址。

## 卸载

```sh
magpie plugin remove magpie-quota-expiry
```

## 许可证

[MIT](LICENSE)
