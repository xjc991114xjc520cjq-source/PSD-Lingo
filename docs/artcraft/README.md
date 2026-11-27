# PhotoCraft / VectorCraft 集成验收

目标仍在进行：两款引擎作为新增后端覆盖灵搭现有完整流程；保留 Photoshop / Illustrator；未测试和失败的流程不得记为完成。功能清单见 capability-matrix.json。

工作树：`C:/Users/JC/.codex/worktrees/sparkit-artcraft-backends/PSD-Lingo`，分支 `codex/artcraft-backends`。起点 `fa555d7` / 0.3.111。软件功能开发聊天为 `01a21bc2-d20b-7022-8ebf-6d653bbddc55`，仅通过具体提交协调，不复制其未提交修改。

## 当前实现和证据

- 默认 `adobe`，开发进程显式设置 `SPARKIT_BACKEND=artcraft` 才切换新导入；不更改安装版或全局环境。
- 新增持久无界面引擎会话、真实元数据导入、renderer 导入合同、背景隐藏、批准文案计划、分流执行、原生副本保存和独立会话重开核对。源文件前后检查 SHA256；输出禁止覆盖；引擎仅向每次独立目录写入，再以排他复制交付。
- 中文/数字混合字号简单样本、UTF16 到 UTF8/码点边界、整数扩大样式映射测试通过。隐藏和清除文字的原生保存重开通过。
- 最近日志：`work/artcraft-regression.log`，1058 项 Node 回归全部通过。首次运行缺少忽略的本机 helper，8 项失败；在本工作树运行 `node services/build-helper.cjs` 补齐后复测通过。
- 真实引擎测试：`node --test tests/artcraft.runtime.cjs`。样本、哈希、before/after、执行收据存于 `work/evidence/runtime/`；这些包含每次唯一目录，不提交生成文件。
- 已查看最初两张 480×320 简单 JPG，文字/整数/小数层级显示正常；中文回退字形在两引擎间有区别。普通测试通过不能视为客户文件视觉验收，更不能证明优于 Adobe。

目前只接通部分共享入口。实际 Electron 点击、工作记录恢复、多语言整批、最终审验、自动适配、字体替换、复杂混合属性、画板、SKU、产品/赠品模板、容器、嵌套对象、取消/接续和 Adobe 重新打开新引擎输出，均未完成整体验收。未接通的改动合同应拒绝，不能静默忽略；其他入口仍需逐项迁移并验证。此开发分支不可作为已完成版本发布。

## 引擎源码

官方可执行文件：`D:/ArtCraft/PhotoCraft/photocraft-cli.exe` 0.23.1；`D:/ArtCraft/VectorCraft/vectorcraft-cli.exe` 0.24.1。

完整源码存于忽略目录 `work/engines/`。源码归档和安装包哈希另见本机 `D:/Documents/ChatGPT/批量改字/outputs/ArtCraft评估-2026-11-27`。

PhotoCraft 源码归档 SHA256：`BC699D0F6E52B187B6B583961443D2692C87AECBFF00A060B78064A5F0BE4564`；VectorCraft：`EEC0F0CFBB97908B4AC2F80A5406E4FE7FE2E4C19EBD5B929003757C238D7EF2`。

PhotoCraft 本地源码基线提交 `d186edd9aefac4597c64c0026351d1414e000dc4`，锁定状态修补提交 `3e07eb21e61d52ce29b2011db8da3e4a2f74b815`。可移植补丁：`patches/photocraft/0001-inspect-locks.patch`。

复现：创建文字→`layer.setProps locked:true`→`doc.inspect`，官方 0.23.1 返回节点没有 locked/locks，证据 `work/evidence/locks/inspect-locks.json`。补丁增加本层锁定字段，适配层可据祖先链识别继承锁定。引擎本身已有锁定文字写入防线；当前不能宣称导入显示已修复。

Rust 1.95.0 已安装。源码测试尝试失败：缺 MSVC `link.exe`，日志 `work/photocraft-source-test.log`。Microsoft C++ Build Tools 官方安装程序已下载、Authenticode 验签 Valid；当前账户非管理员，已向用户说明需要系统管理员确认。补丁尚未编译/运行，不替换官方引擎、不标记通过。

## 后续验收门槛

每项流程记录：实际业务入口、输入结构/字体/哈希、批准来源、操作计划、输出/重开/样式和图像证据、失败/恢复、Adobe 回归与限制。将结构通过、图像已查看、设计通过、客户确认分别记录。软件本体缺陷提供最小复现、证据与补缺合同给功能开发聊天；收到可合并提交后复测。
