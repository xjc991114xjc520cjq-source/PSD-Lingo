# Windows 0.3.124 发布后 Mac 门禁状态

日期：2026-11-30。GitHub API 实际读取 Windows Latest 为 `v0.3.124`。Mac 累计功能提交及边界仍为 `c50a093`、`cc690f5`、`e9152a0`、`6c3ebca`；scratch 评估记录为 `a7f603b`，没有接入 Windows 引擎。

开始准备独立 Mac 0.3.116 门禁时，SSH alias infinite-canvas-mac 对应主机连接超时，SCP 未能传输源码，后续有限超时 SSH 重试同样失败。没有开始远程完整包构建、Aqua Electron 回归或 0.3.115→0.3.116 DMG 实际替换验收，没有得到这些步骤的成功证据。

本地已准备忽略目录中的源代码 ZIP 和 116 版构建/门禁脚本，仅为后续复用；不构成发布资产。仅由本轮产生的 package.json 0.3.116 版本准备已撤回到 0.3.115，所有已提交功能不动。未发布、未安装、未改变 Mac feed 或 Windows Latest、未操作客户进程。

已有证据是 6c3ebca 的本机 1127 通过/3 跳过及远程 Mac 86 项专项通过，不能替代本次完整正式包门禁。恢复远程后，应完成当前源码全量 Mac 回归、Electron 助手/会话/记录、打包签名/首次启动助手和实际 DMG 替换重开，再归档验签并发布独立 Mac 通道。Photo .20/r2 为 Windows 二进制；Mac Craft 执行层和原生能力仍未交付，不纳入此包或声称已解决 Mac 大稿。
