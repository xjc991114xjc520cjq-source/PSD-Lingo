# 本机 PhotoCraft 源码构建

2026-11-30 原生内存维护：Photo 源码 `568c879` / 补丁 `0019` 修复自动化 PSD/PSB 整文件缓冲，增加可信启动的无损暂存盘配置和只读内存探针；共享提示 `734cee5` 合入为 `839a4da`。三包测试 1670 通过/12 忽略，严格 Clippy、分层、Wasm 与真实 CLI 暂存前后 PSB 重开导出一致性通过。仅源码和后台验证产物，没有替换安装版或发布；客户大稿、产品暂存接入和 Mac 验收仍待完成。精确合同与证据见 [原生导入根因与验收](../../practice-records/2026-11-30-memory-admission/原生导入根因与验收.md)。


最新状态（2026-11-28）：PhotoCraft深层文字已接入实际renderer/preload/IPC及main函数：PSD/PSB两层嵌入混合字号/颜色、共享实例/跨重名板增量扫描、真实仿射/投影位置、局部位移/行距、全文字体组合、撤销重做、保存恢复及最终JPG传输通过。字体共享补丁c59f0b8已合入4497f34，真实新字体摘要、受限旧记录迁移及篡改拒绝/工作区保留通过。证据 work/evidence/craft-native-text-1795823004173；1181项Node通过。源码fb60ca5/补丁0012新增真实smartPlacement，当前CPU CLI SHA256 AA071A1C1D8E4CE434CBF7D8F203873C26EF4FA8CA7FC2E684D0ED759D3F2873；完整engine lib3645通过、16忽略。审验回包确定性，完整main授权启动、SKU/多语言/全部组合及新源码全门禁尚未完成，原Adobe保留，未发布。见practice-records/2026-11-28-craft-native-text/实施与验收.md。

以下保留较早阶段记录；旧CLI哈希与验证范围不替代上述当前状态。

最新嵌套文字源码修复：efaedaaed67bcedbc45806cbca514985dcbe05da，补丁0011同步智能对象裁切时文字缓存/内存与持久TySh平移。CPU CLI 已实际重编（--no-default-features），SHA256 7E69FE1587F56446CD2B3AD54DC2AC6290A77A504A239AA9D1E346B3169288E8。新增源码专项、真实PSD/PSB两层回嵌可见字形/保存重开和既有画板全链路通过；完整engine lib回归3644通过、0失败、16忽略（work/photo-nested-engine-lib.log）。历史a986bee的四包/语料结果不自动算作新源码全门禁。见practice-records/2026-11-28-photocraft-nested-text/实施与验收.md，初次白图测试的误判已撤回并保留失败证据。

当前源码为忽略目录 `work/engines/photocraft-0.23.1`，十项可移植补丁见 `patches/photocraft/`（第五项修正字体夹具整数字重类型，第六项修正取消测试的工作内存规模，第七项等价简化三处格式谓词，第八项整理命令守卫，第九项修复Windows目录链接测试夹具，第十项以真实启动边界同步取消测试）。安装版与试编译产物分离；只有实际编译、专项、格式/结构/样式重开及业务验收通过后，才可将试编译产物用于集成。准备工具链不代表引擎修复已通过。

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

最终源码追加（2026-11-28）：命令match守卫等价整理提交3caa37a，补丁0008；干净ask保持允许、脏ask保持拒绝。Windows只读根目录越界写入测试首次因os1314失败；提交c82ca17/补丁0009使用非提权junction回退实际验证同一路径隔离，不跳过断言。automation it109通过；全四包lib+tests首次6286通过/1失败/42忽略（45目标），失败目标修复后整体109通过。完整严格Clippy四包 --all-targets -D warnings最终通过work/photocraft-final-clippy.log；最终Wasm23 crates及HEIF通过work/photocraft-final-wasm.log；当前三个修改文件rustfmt检查通过；实际panic_hunt1通过work/photocraft-final-panic-hunt.log。release语料测试仍在首次编译work/photocraft-release-corpus.log，不能当通过。最终源码CLI重建进行中work/photocraft-final-cli-build.log，未取得终态和新SHA256前仍保留此前试验产物来源记录。正式安装版未替换。

C盘增量缓存已移到D:/PSD-Lingo/work/artcraft-target/photocraft-gnu-incremental-archive-20261128，释放约19GB；不移动源码或改写工具链默认设置。可恢复缓存不是源码交付物，未纳入Git。

最终试验CLI重建终态0（2分36秒），源码c82ca171673f0dda09b0c9a78f86916db349f076，SHA256 97B7CEDB502F46D9EBD4D12B87D1B4A3C3525BA4E72BAEC2EFDDDF63E0E2DA1F。显式注入路径的真实双引擎组合预览/保存重开/像素相等通过work/evidence/combined-preview-1795805966691/verified.json；Photo实际renderer新增/撤销重做/项目恢复/位置重测/保存重开JPG通过work/evidence/creation-ui-1795805966701/verified.json；真实助手Photo已有改字+新增→最终JPG审验通过work/evidence/assistant-final-photo-1795805993810/verified.json（确定性actor与审验，0外部模型）。此哈希属于新构建，不覆盖旧1af30fa构建的历史证据；正式安装版仍不变。release语料尚无终态，整套后端未验收完成。

九补丁已做从上游d186edd的独立index完整重放。最终tree fc51eda48f73e22f2c7520fb1de223a28c617e73与c82ca17相同，证据work/photocraft-patch-replay.json。补丁必须保留git format-patch原生字节（0003含真实源CR）；仓库.gitattributes仅对patch文件禁止自动改写，原有设计技能LF规则保持。

最终全包重跑exit101，6286通过/1失败/42忽略：取消测试假定blur超过100ms，在快路径失效。a986beea8668cac1a08fa675f111071d260cd800/0010以仅cfg(test)启动边界oneshot代替速度假设，先启动真实任务/装备Abandon，在结果发布前drop实际future，再观察真实cancelled和原稿不变。139库测试连续6轮通过；automation严格Clippy通过work/photocraft-final-cancel-clippy.log。不是正常取消算法改动；全包命令原失败不删改，42忽略及语料未通过继续保留。当前10补丁完整重放tree608729c4eabdcbb2160c7f3bb6c72d7394f47e70与a986bee相同，CLI仍准确归属此前c82ca17构建/既有哈希。

追加a986bee最终Wasm终态0，23 crates及HEIF通过，work/photocraft-after-cancel-wasm.log。

四核心包完整复跑最终终态0：在a986beea8668cac1a08fa675f111071d260cd800执行 `cargo +1.95.0-x86_64-pc-windows-gnu test -p photocraft-io -p photocraft-text -p photocraft-engine -p photocraft-automation --lib --tests`，45个测试目标共6287通过、0失败、42忽略。完整日志work/photocraft-after-cancel-complete-tests.log，汇总work/photocraft-after-cancel-complete-verified.json。旧两次exit101/6286通过1失败的记录保留；此次以同一最终源码实际整条命令成功关闭取消时序失败，不以139专项替代整套命令。42项忽略测试未转成通过；四包不是未运行的其他crate。CLI仍为c82ca17实际构建/原SHA256，a986bee仅测试同步差异，不冒称已重编CLI。release语料依旧原session81372运行、未有终态。

追加release语料终态：原长任务自然结束exit0，45个测试目标7361通过、0失败、43忽略，源码a986beea8668cac1a08fa675f111071d260cd800。证据work/photocraft-release-corpus.log及work/photocraft-release-corpus-verified.json。此前等待记录保留；不把43忽略计入通过，不以此替代所有crate的门禁。

PhotoCraft后续追加（2026-11-28，赠品）：b27dc6b5c5391b8fa47a08f3fcca5bbb5371982b / 补丁0013增加文档内嵌入字节只读摘要接口与自动化明确授权，并修复跨文档/新文档复制遗漏PSD全局块内嵌入源字节。仅携带选中对象所需字节，避免覆盖目标同UUID来源；不读取外部路径。试验CPU CLI SHA256 B315E8E49566F020A98594D4790329299CCB26313A3D984898B44736D52FB9FA。最终engine库3647通过/16忽略，automation139通过，严格两包Clippy全目标、6文件格式及30crate层级通过；parity、panic重跑及Wasm终态通过（详见赠品记录）；旧源码语料不冒称本次通过。真实赠品PSD/PSB 8链路及取消/素材篡改拒绝证据work/evidence/template-gifts-1795827169817；完整边界见practice-records/2026-11-28-craft-template-gifts/实施与验收.md。正式安装版未替换。

## VectorCraft 0.24.1独立源码构建

追加完整图层复制补丁0003：保留 layer 属性/子树/资源并按源顺序复制到目标顶层，Sparkit 图层根与整文档根模板接通。engine lib 5535通过/2忽略、clipboard44通过；CLI SHA256 `8BF173A3EE6155B1B99334410028A2F3242921B9EAD1942118FDB1120316165B`，仅进程注入。图层/整文档双同名板、80%缩放、实际双槽UI保存恢复与AI/JPG通过，证据与边界见 `practice-records/2026-11-28-vector-template-layer-roots/实施与验收.md`。全源码CI初次fmt通过、Clippy逐轮揭示原有守卫告警；0004仅等价整理18个文件中的守卫，未放宽lint，最终fmt及全workspace严格Clippy通过（work/vector-source-ci-guards5.log），完整测试首次编译及其余门禁未完成，不得记为全门禁通过。源包仍非独立Git库，补丁切片精确重放，不提交引擎二进制。

原始归档位于work/engines/vectorcraft-0.24.1，不是独立Git库。补丁以原归档源文件生成，docs/artcraft/patches/vectorcraft/0001修复独立空文字/纯空白AI写入和读回及原首run样式保留；0002修复无base重编码标记*1误匹配系统字体。两补丁在独立原始源码切片index通过git apply --cached --check，不提交完整引擎或二进制。正常变换/样式/几何守卫保持，纯空白thread仍不支持。

使用上文相同GNU工具链/真实gcc异常库映射与进程TEMP；Set-Location改为work/engines/vectorcraft-0.24.1，CARGO_TARGET_DIR设D:/PSD-Lingo/work/artcraft-target/vectorcraft-gnu。实际执行cargo +1.95.0-x86_64-pc-windows-gnu test -p vectorcraft-eps --lib（1405通过、0失败、0忽略，work/vector-empty-eps-final.log），随后build -p vectorcraft-cli（exit0，work/vector-empty-cli-build.log）。rustfmt --check通过work/vector-empty-format-final.log。

试验CLI：D:/PSD-Lingo/work/artcraft-target/vectorcraft-gnu/debug/vectorcraft-cli.exe，SHA256 B8DD0BE04AEF3DD97CE2361DAF2CC7443704AA0226BC1AC298908C6CE07DEC0D。通过SPARKIT_VECTORCRAFT_EXE仅对本进程注入；不替换D:/ArtCraft。实际空白→保存重开→重新写入及完整bulk界面/交付验证见2026-11-28-craft-bulk记录。EPS库不等于整个源码workspace，Clippy/Wasm/全语料无通过证据。

### PhotoCraft 0014 精确形状导入

源码452a7c04c732318cd2c5a7ae8a8b39d67971318c只在完整PSD路径证明vogk几何时恢复精确形状，修跨画布重建的边缘偏移。独立索引重放树682c82bfe9b84ed5d2b10dd42fe6f2ce4e9341d2匹配。CLI SHA256 4623450077F93732F8C6DEF478692EE801EA5AD299E8EF4AE60B918A7312E40F；io 686通过/2忽略、io全目标严格Clippy及修改文件rustfmt通过。模板界面逐板实际像素与原生PSD/PSB流程见practice-records/2026-11-28-craft-template-ui/实施与验收.md。完整最终语料/整合门禁待验收，不替换正式安装版。

### PhotoCraft 嵌入对象保留与历史源 UUID 冲突修复

0015 / 26646aa3bfd0860021603bb9516288173bea3d73 修复新嵌入源 UUID 命中另一分配器生命周期的历史全局记录，导致同字节不同名素材保存重开使用旧名称。最小Rust专项修复前失败、修复后通过，覆盖PSD/PSB、保留/已删除旧对象、共享新实例及连续占用UUID。CPU试验CLI SHA256 D9F0FF23F766D8BF784354F757C4ABA9DB6DFDC3131390EC21F1F0EBE95D83A7（--no-default-features）；独立索引重放树8e32674aff100163da3305e71bfc5e2fbe031942。io1280通过/12忽略、严格Clippy/格式/30层级/23Wasm+HEIF通过；新源码release语料仍运行，work/photo-embed-uuid-corpus.log。旧0014语料编译因处理此已确认缺陷主动终止，未运行完测试，不算通过。完整限定验收与失败证据见practice-records/2026-11-28-craft-template-embedded/实施与验收.md。正式安装版未替换。

0016 / 17dff2b24c9addd4dbd3e2b926c3e46561a8bf57 将既有纯内存 newSmartObjectViaCopy 纳入自动化允许项，显式path仍拒绝；不放宽磁盘权限。141 automation、严格Clippy/格式/30层级通过；独立索引补丁重放树03067b76b74556b4cc5671a72e0032921ce3d988通过（work/photo-patch16-replay.json）。当前CPU试验CLI SHA256 AED7B6A72A00653164BE42919255E7F993CF4221405F734BA279709A083341A7，--no-default-features；正式安装版未替换。双层共享模板实机仍待验收，io/engine语料门禁沿0015继续运行，均未记为通过。
0017 / 1fae83482e39d5f10d7129a4e51eb7059f137f1a：完整release语料0015最终有矢量块无修改往返失败（原192→190字节），不再记为运行或通过。已用独立合成小样先复现，再修正精确live路径与PSD量化路径的保留判断；实际锚点编辑仍重建。io1281通过/12忽略、严格Clippy/格式/30层级/23Wasm+HEIF及独立补丁重放通过。当前CPU CLI SHA256 0920CC31D89538F8B368476B84D2F07644E5550A3C469172C201049B26B36185；最终新源码完整release语料session60013仍运行，不能算通过。正式安装引擎未替换，详细证据practice-records/2026-11-28-photocraft-vector-padding/实施与验收.md。

0017最终终态追加：会话60013自然退出0，45套release语料7368通过/0失败/43忽略（work/photo-vector-padding-corpus.log），包含原矢量块往返失败专项。原“仍运行”保留为历史状态，以此终态与对应实施记录为准。只关闭该完整语料门禁，未代表整个双后端目标完成。


### 完整源码 CI guards5 终态

work/vector-source-ci-guards5.log 对应会话38957自然退出1：fmt与严格Clippy通过；workspace测试在vectorcraft-text停止（574通过、2失败、1忽略），失败为mojikumi_halves_line_end_and_consecutive_punctuation及burasagari_hangs_a_comma_or_full_stop_outside_the_line。后者水平标点实际advance为8.98，测试期望10，正在核对字体选择/度量与排版实现。doctests、no-bundled-fonts、pdf-deps、assets、brands、cursors、i18n-report、ui-commands、layers、wasm均被CI跳过，未通过。先前“运行中”为历史状态，以本终态为准；六条固定CLI实际业务验收仍独立保留，整个目标未完成。


### 字体相关测试修复0005与重新验证

诊断work/vector-mojikumi-metrics.log确认全局fallback为本机Heiti SC，20pt下句号19.00390625、逗号18.984375，非精确一em；原测试仅在偏差>2pt时跳过，却要求减去半em后严格10pt。排版punct_half原本是扣除半em，并非把剩余宽度强制改为半em，故不更改生产排版。0005用已内置OFL Source Sans 3轮廓和原创新cmap/hmtx构造独立精确一em测试字体，保留原精确断言，删除这两项的静默跳过；另加950/1000em标点在横排/竖排原19pt→9pt回归。不引入外部字体文件。work/vector-mojikumi-text-final.log文字库577通过/0失败/1忽略；独立两文件补丁重放逐字节及逆向检查通过，work/vector-mojikumi-patch-replay.json。

完整CI已重启work/vector-source-ci-fixtures-final.log。源码解压目录没有独立.git，原生xtask的repo_files依赖git ls-files；本次进程使用工作目录work/vector-native-ci-index.git的隔离索引及GIT_WORK_TREE指向源码，实际纳入2765文件，避免上级仓库忽略目录导致资源扫描为空。未改原生CI代码、未新增远程、未修改主项目Git索引、未提交整份vendor源码。0005仅测试代码，六条业务证据仍对应已固定0004 CLI；本次完整CI终态尚未确认。


### 源码CI新增终态与舍入测试0006

work/vector-source-ci-fixtures-final.log自然退出1：fmt、严格Clippy及文字577/0失败/1忽略通过，随后trace为252通过/1失败/1忽略，CI在test停止，其余门禁仍跳过。独立work/vector-round-oracle-before.log再次复现level_is_round_for_every_value_that_can_occur：输入0.49999999999999994时level为0，本机GNU目标v.round()为1。生产level的精确半值比较满足nearest/half-up，不能改为错误的1来迎合平台oracle。0006只修函数说明和测试oracle，保留生产实现：明确列出边界期望、每个半整数及相邻IEEE值，完整255×4096二进制网格以整数(i+2048)/4096对照，不再用同一平台round作真值。其他逐字节滤波参考测试保持不变。work/vector-round-trace-final.log为253通过/0失败/1忽略；补丁逐字节及逆向重放通过work/vector-round-patch-replay.json。

完整CI重新执行work/vector-source-ci-round-final.log，隔离索引包含2765原生源码文件；索引树记录work/vector-native-ci-final-tree.txt。未取得新终态前仍不能记为全门禁通过。0005/0006不改变生产算法，固定0004 CLI的六条UI原生证据不冒充新源码构建产物。


### 最终完整源码CI：13项通过

会话40717自然退出0，work/vector-source-ci-round-final.log明确CI summary: all 13 steps passed。门禁为fmt、全workspace/all-targets严格Clippy、workspace unit/integration、doctests、no-bundled-fonts、pdf-deps、assets、brands、cursors、i18n-report、ui-commands、layers、wasm。主test阶段84套18266通过/0失败/20忽略；doctest编译26套，实际0文档用例；no-bundled-fonts两套3通过；i18n-report专项1通过。真实源目录335资源署名及30crate层级通过，Wasm仅编译检查通过，不代表浏览器实机。隔离源码索引树6a4344d2bcc1b029ec38ff261c5df7f68bbca534，2765文件；收据work/vector-source-ci-final-verified.json。未提供的可选外部语料/字体不认定覆盖，不把源码测试等同全部业务组合或客户视觉验收。此前失败/运行中记录保留历史，以本终态为准。

本轮Sparkit主生产服务只扩展已验证的图层根/文档根模板复制；固定0004 CLI六条实际UI链路证据保留，0005/0006为测试及说明修复，未把其源码状态冒称业务产物已换装。1203项Node回归沿用本轮生产服务变更后结果work/vector-layer-node.log；不重复无新增风险的测试。正式引擎安装目录与发布版本未替换，PS/AI路线保留且本轮未调用。整体目标继续，画板删除/重编号、合成斜体外观、全部SKU/多语言和复杂组合、完整main/真实助手/模型、保留Adobe路径实机与性能仍待完成。

### 0007 当前候选完整门禁与冻结产物

`work/vector-faux-source-ci-capture-final.log` 退出0，13步骤全部通过；主test阶段18271通过/0失败/20忽略。11文件补丁 SHA256 `45efb4fd4f4af04221a6559095359f3f03673f361a6521681396e0c783f80a9d`，隔离源码树 `64d68018862c03858ec761a85615a1ce420cf49a`，正反向字节重放通过。使用既有 GNU 工具链、LIBRARY_PATH 与 TEMP 设置后 `cargo build -p vectorcraft-cli` 退出0，冻结产物 `D:/PSD-Lingo/work/artcraft-tested/vectorcraft-0007-db861706.exe`，SHA256 `DB8617062E5C8722FA2685B4C50E922000AC5DE4C13D1E310FAEE0F61D50979A`。自有格式伪斜体、产品原位修改及字体需求组合真实UI/原生复验通过。AI外部编辑数据伪斜体仍告警且专项退出1，不能作为该格式通过。详见2026-11-28-vector-template-appearance记录；正式安装与原Adobe路径未替换。


### PhotoCraft 0018 精确 OpenType 特性持久化

基于0017的1fae834，源码提交a87eba7；补丁0018-exact-opentype-features.patch，三处文字源码/测试改动，无新依赖。公开Photoshop字段继续写入，以经校验的PhotoCraftOpenTypeFeatures补足精确列表/数值/顺序，旧命名Txt2键集合不变。GNU 1.95.0 构建photocraft-cli退出0。冻结photocraft-0018-1b3610ed.exe，SHA256 1B3610EDB5C6A76F2E4603326405834BE551FD07D6844E35BBDF7CD226DAC36C。text 349通过/5忽略；IO语料1325通过/12忽略；严格text all-targets Clippy与text wasm32编译通过。14种真实PSD/PSB特性完整snapshot与保存重开像素通过，work/evidence/features-1795945452652/verified.json。不把这一组局部门禁当整份源码全workspace CI，不代表Adobe读写或客户整批验收。


### PhotoCraft 0020 内存能力合同与候选身份

原生能力提交 `1d486fb43289e6cb6d37b00edef26a0fc439cb58` 基于0019，只增加无会话的 `serve --memory-capabilities` 版本1合同及对应测试。0020补丁在568c879独立索引重放后与该提交树完全相同。既有Sparkit外壳另封存为完整源码提交 `d1eb7a473a860ab37271072106e7dda33c5a0771`，其树为 `692433d7b5828587f17aa6bd3b1ff7c1490a704a`；16个外壳文件与已验证的维护基线逐字节一致。

候选使用GNU 1.95.0、release优化、Photo GUI的sparkit-engine/heif及CLI heif，保留原内置UI字体与系统字体路线；可选CRAFT_FONTS与旧本机构建一样为空。构建显式设置PHOTOCRAFT_OVERRIDE_VERSION=0.23.1-sparkit.20、PHOTOCRAFT_BUILD_SHA为上述完整源码提交、PHOTOCRAFT_BUILD_DATE=2026-11-30、PHOTOCRAFT_REQUIRE_WINRES=1。首次未带身份标记的release构建仅作测试，不作为最终候选发布。

本轮automation/CLI串行354测试通过，两个crate的all-targets严格Clippy通过；先前并行测试因本机Windows提交额度不足出现mmap1455，保留失败日志，已以串行成功终态替代。0019完整1329通过/12忽略的IO语料与跨平台性能比较跳过边界沿用，不把新能力flag称为新的解码算法或性能提升。最终候选哈希、实际安装器及生产服务收据见同目录2026-11-30-memory-admission记录；客户大稿、完整Electron renderer和Mac本轮未验收。
