# 本机 PhotoCraft 源码构建

当前源码为忽略目录 `work/engines/photocraft-0.23.1`，七项可移植补丁见 `patches/photocraft/`（第五项修正字体夹具整数字重类型，第六项修正取消测试的工作内存规模，第七项等价简化三处格式谓词）。安装版与试编译产物分离；只有实际编译、专项、格式/结构/样式重开及业务验收通过后，才可将试编译产物用于集成。准备工具链不代表引擎修复已通过。

本机默认 MSVC Rust 1.95.0 缺 `link.exe`。新增 GNU host toolchain，未更改默认工具链：`1.95.0-x86_64-pc-windows-gnu`。免管理员工具包来自 [w64devkit 官方 release](https://github.com/skeeto/w64devkit/releases/tag/v2.11.0)，文件 `w64devkit-x64-2.11.0.7z.exe` SHA256 为 `54C2BB9962E8A30C8270E34C5EFC3D5FEE579F53087FA7D435B95FBBA2AF7B2B`，已与官方资产摘要核对。包与解压目录仅在忽略的 `work/toolchains/`，不提交二进制。

w64devkit 2.11.0 的异常展开函数编入真实 `libgcc.a`，不单列 `libgcc_eh.a`；见[维护者说明](https://github.com/skeeto/w64devkit/issues/152)。本机通过 `nm` 确认 `_Unwind_RaiseException`、`_Unwind_Resume` 和 `__gcc_personality_seh0` 确实存在。独立目录 `work/toolchains/w64-rust-compat/libgcc_eh.a` 使用 GNU ld 文本脚本 `INPUT(-lgcc)`，让 Rust 要求的名称解析到该实际库；没有空库或丢弃未解析符号。原工具包未改写。Rust 编译及实际执行 `catch_unwind`、线程创建与 join 探针通过，源码见忽略的 `work/toolchains/gnu-probe.rs`；这不替代 PhotoCraft 自身的测试。

命令均由 PowerShell 7 执行。环境变量仅供该进程；不要全局修改 PATH、TEMP 或 Rust 默认工具链。工作树根目录运行时：

```powershell
$taskRoot = (Get-Location).Path
$env:TEMP = 'D:/PSD-Lingo/work/temp'
$env:TMP = $env:TEMP
$env:PATH = (Join-Path $taskRoot 'work/toolchains/w64devkit/bin') + ';' + $env:PATH
$env:LIBRARY_PATH = Join-Path $taskRoot 'work/toolchains/w64-rust-compat'
Set-Location (Join-Path $taskRoot 'work/engines/photocraft-0.23.1')
& 'C:/Users/JC/.cargo/bin/cargo.exe' +1.95.0-x86_64-pc-windows-gnu test -p photocraft-io allocator_matches_actual_export_after_delete_and_creation
```

首次 GNU 构建日志为 `work/photocraft-identity-gnu-test.log`，缺独立 gcc_eh 名称而失败；加入上述真实库映射后的尝试见 `work/photocraft-identity-gnu-test-linked.log`。具体结果以日志终态和专项证据为准，不以出现 Compiling 或产物路径作为通过证明。

已完成的两个源码专项：持久ID分配与实际PSD导出一致性（1项通过，`work/photocraft-identity-gnu-test-linked.log`）；显式字体款式标签往返（1项通过，`work/photocraft-fontstyle-gnu-test-fixed.log`）。字体专项首次因夹具 `weight:700.0` 与真实 `u16` 类型不符而编译失败，1af30fa修正为700，补丁0005保留修正。两项专项不代表完整源码回归或真实CLI重开已通过。

源码CPU试验CLI现已完成编译（development profile，7分30秒），日志 `work/photocraft-cli-gnu-build.log`。产物SHA256为 `D5E23DC05B9E966318929DA3AEDF9CC80142D1DDCA47EA5AE6E5D2143F3ACD71`，源码HEAD `1af30fabbcd779edc0754600e76e8a6ebd5fa8a9`。显式测试路径注入，不替换安装版。真实组合保存重开/JPG/像素一致、普通UI恢复/交付、助手最终JPG以及双同名画板逐板交付已分别通过，详见实施与验收记录。完整源码包回归仍在编译，Clippy、layers、wasm及语料门禁待完成；这些小样不表示完整产品可交付。

源码库回归追加：io685、text348、engine3643、automation139，共4815通过/23忽略；依赖层级30 crates通过。automation原6000尺寸/半径1000的取消夹具被真实内存门禁提前拒绝，0006改为2048/40后仍检查100ms取消、取消状态及文档不变，全套139通过。此修正仅测试，试验CLI哈希不变。当前源码HEAD为82bc103d185766eae4f686b601f9672d1228a187。严格Clippy失败于原有psd/codepage.rs:243布尔表达式的nonminimal_bool（work/photocraft-source-clippy.log），未抑制；Wasm与语料尚无通过终态。完整源码门禁仍未完成。

追加终态：Wasm23 crates+HEIF检查通过（在最后RAW/IO谓词修改前）；语料固定pin下载及摘要校验重试后通过，尚未执行语料测试。0007等价简化PSD/RAW/IO三处谓词，专项37/19/101通过（其中IO1忽略）；源码HEAD9ba5b30237f6d52c6930a4ffe6c3f4939e4484c2，当前CLI仍为1af30fa生产源码构建，不包含0007。严格Clippy继续失败于engine两处原有collapsible_match，未降级lint或将失败记为通过。全部集成/语料/最终源码重建及Wasm复跑仍待完成，实际终态见实施与验收记录。
