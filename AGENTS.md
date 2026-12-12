# 项目约定

- 修改本插件前先读 `docs/MAGPIE_PLUGIN_SPEC.md`；该文件是官方插件规范的本地速查入口。
- 两者冲突时以 `docs/MAGPIE_PLUGIN_SPEC_FULL.md` 为准；简版未覆盖或表述不清时，按标题查完整版的对应章节。
- 页面代码必须遵守 Magpie 页面沙盒与 CSP：只用本地脚本文件，不内联脚本，不联网，不引用页面目录外的资源。
- 供应商图标统一由宿主转换为 `data:image/…`，通过 `page/data.js` 交给页面。
