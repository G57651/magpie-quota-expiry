# 额度到期看板

一个 Magpie 页面插件，用来集中查看所有已登录账户的额度重置、积分作废和套餐到期时间。

页面会按账户整理 Magpie 中的额度信息，重点标出即将作废的积分，并显示精确到秒的到期时间。界面为中文。

## 功能

### 额度总览

- 按账户展示额度窗口、已用比例、重置时间、积分作废时间和余额。
- 展示最近重置、最近作废和未来 24 小时内的到期事件。
- 倒计时按紧急程度着色，并精确显示到年月日、时分秒。
- 支持按最近到期、供应商或已用比例排序。
- 支持筛选出存在积分作废时间的账户。
- 排序和筛选偏好保存在 Magpie 插件选项中，下次打开自动恢复。
- 数据超过 3 分钟未更新时，页面会提示插件宿主可能已经停止。

### 到期明细

- 3 天内到期的积分全部展开；3 天之后最多再显示最近 3 条。
- 每个平台的积分分别显示在各自账户卡中，不跨平台或跨窗口合并。
- WorkBuddy 的即将过期积分会显示来源渠道、剩余数量和精确到期时间。
- WorkBuddy 的 `Credits`、`Extra credits`、`Total credits` 分别显示为「套餐积分」「额外积分」「总积分」。
- Trae CN 与 Trae Global 按 Trae 客户端的做法，列出最近到期的 3 个积分批次。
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
3. 使用页面顶部的排序和筛选控件查看需要关注的账户，偏好会自动保存。
4. 点击「刷新」会立即重新读取页面数据；页面每 30 秒读取一次，切回标签页时也会立即刷新，倒计时每秒更新。

## 数据来源与隐私

| 数据 | 来源 |
| --- | --- |
| 账户、额度窗口、重置和余额 | Magpie 网关的 `/v1/magpie/quotas` |
| Trae CN 积分批次 | Magpie 网关，由 Trae 插件把每个未到期批次作为只展示的额度窗口返回 |
| WorkBuddy 积分批次 | Magpie 网关，由 WorkBuddy 插件把每个未到期积分包作为只展示的额度窗口返回 |
| 供应商名称和图标 | Magpie 的 `plugin-providers.json`，优先使用其中的名称和图标，缺失时使用内置图标 |

- 宿主只请求 Magpie 网关的 `/v1/magpie/quotas`，不读取任何登录凭据，也不直接联系 Trae 或 WorkBuddy。
- 批次由 Trae / WorkBuddy 插件自己写进额度卡片，页面只读网关已经给出的结果。
- 页面在 Magpie 沙盒中运行，不联网，也不使用 `magpie.read()`。
- 页面只展示供应商、账号名、套餐信息、额度窗口、使用比例、时间和余额。
- 页面数据由宿主写入同目录的 `page/data.js`；该文件是运行时数据，已在 `.gitignore` 中排除，不进入仓库。

## 要求

- Magpie 正在运行。
- 插件目录可写，用于更新 `page/data.js`。

## 项目结构

```text
.
├── index.mjs                 # 插件宿主：读取额度、处理图标、写入页面数据
├── page/
│   ├── index.html            # 页面入口
│   ├── app.js                # 页面渲染
│   ├── style.css             # 页面样式
│   ├── icon.svg              # 页面图标
│   └── data.js               # 运行时数据（不入库，宿主写入）
├── assets/                   # 内置供应商图标
└── docs/
    ├── MAGPIE_PLUGIN_SPEC.md       # 开发规范速查
    └── MAGPIE_PLUGIN_SPEC_FULL.md  # 完整规范
```

## 卸载

```sh
magpie plugin remove magpie-quota-expiry
```

## 许可证

[MIT](LICENSE)
