# PhotoCraft / VectorCraft 集成验收

最新候选0007伪斜体仅通过Vector自有工程格式的真实像素/保存重开/恢复直立验证；AI对外文字编辑数据仍有警告，完整模板UI未通过。候选源码完整CI重跑中，1212项Node及固定新CLI六条既有模板UI回归通过。以下Vector完整13项CI结论属于0006基线，不能套用于0007。见 `practice-records/2026-11-28-vector-template-appearance/实施与验收.md`。

Vector字体与需求改字组合新增真实闭环：实际字体目录/Arial Bold、嵌套混合字号颜色、普通/单多行日期、字体撤销重做、磁盘项目恢复、同任务接续及前后预览/JPG一致通过。提供器资格判断复用严格mixed校验，共享收尾文件索引补丁a392dc2已合入；1215项Node通过。证据 `work/evidence/vector-request-typography-1795851107526/request-flow/verified.json`，记录 `practice-records/2026-11-28-vector-typography/实施与验收.md`。完整main授权启动、模型、Adobe及全部复杂组合仍未完成。

当前PhotoCraft 0017完整release语料已自然结束：45套、7368通过、0失败、43忽略，work/photo-vector-padding-corpus.log；后文历史“运行中”或旧失败状态以该终态及capability-matrix.json.sourceValidationLatest为准。Vector完整源码CI已自然退出0，13项门禁全部通过；主test阶段18266通过/0失败/20忽略，Wasm为编译检查，work/vector-source-ci-final-verified.json。未提供的外部语料不认定覆盖。

新增 Vector 完整 layer / @document 模板根：原生保留图层属性/隐藏子层/资源/绘制顺序，实际双同名板价格、双赠品槽位 UI、撤销重做、磁盘项目恢复、AI 重开/逐板 JPG 和80%缩放通过。普通分组新CLI回归通过；源码补丁0003、5535项engine lib及44项clipboard通过。全workspace严格Clippy已通过；完整测试发现两项依赖本机标点字体的精确度量假设，0005改为固定字体并保留精确断言，文字库577通过/1忽略，0006修正舍入测试的跨目标oracle；最终完整CI13项全部通过（主test 18266通过/20忽略）；记录 `practice-records/2026-11-28-vector-template-layer-roots/实施与验收.md`。完整启动/全部组合/其余SKU与性能仍未完成，不发布。

新增Vector需求闭环：两层分组内混合文字+普通/单多行日期，经真实任务服务、实际main计划校验与Craft路由、暂停继续、磁盘项目恢复及同任务再导出；JPG字节一致，独立重读完整混合样式/原对象路径保持。证据 work/evidence/vector-request-1795823899034；共享误称Illustrator回包已合入20762cf重建实测。83项相关Node及Photo双格式回归通过。许可启动/全组合/SKU多语言等仍未完成，未发布。见practice-records/2026-11-28-vector-request-flow/实施与验收.md。

新增：PhotoCraft用户需求直达原生改字已通过PSD/PSB实际installAgent任务服务：4层文字含深层混合、单行/多行日期，重复准备去重、来源校验、导出前暂停继续、保存磁盘恢复后同任务复验/再次JPG字节一致。证据 work/evidence/craft-native-text-1795823459155/{psd,psb}/request-flow/verified.json。仅确定性决策/审验；完整main许可、全部任务边界与其他业务未完成。

最新状态（2026-11-28）：PhotoCraft深层文字已接入实际renderer/preload/IPC及main函数：PSD/PSB两层嵌入混合字号/颜色、共享实例/跨重名板增量扫描、真实仿射/投影位置、局部位移/行距、全文字体组合、撤销重做、保存恢复及最终JPG传输通过。字体共享补丁c59f0b8已合入4497f34，真实新字体摘要、受限旧记录迁移及篡改拒绝/工作区保留通过。证据 work/evidence/craft-native-text-1795823004173；1181项Node通过。源码fb60ca5/补丁0012新增真实smartPlacement，当前CPU CLI SHA256 AA071A1C1D8E4CE434CBF7D8F203873C26EF4FA8CA7FC2E684D0ED759D3F2873；完整engine lib3645通过、16忽略。审验回包确定性，完整main授权启动、SKU/多语言/全部组合及新源码全门禁尚未完成，原Adobe保留，未发布。见practice-records/2026-11-28-craft-native-text/实施与验收.md。

以下保留较早阶段记录；旧CLI哈希与验证范围不替代上述当前状态。

最新：PhotoCraft智能对象裁切遗漏持久文字平移已修复（源码efaedaa，补丁0011）。实际PSD/PSB两层嵌套文字修改、回嵌、父图可见字形及保存重开通过，work/evidence/photo-nested-text-1795821218415/verified.json；3644项engine lib通过/16忽略，既有Photo画板真实UI闭环回归通过。首次白图测试误判已撤回并保留失效说明。Sparkit inspect_native_text/configure_native_text尚未接通Craft，此项仅证明原生基础，不标记深层业务完成。详细记录practice-records/2026-11-28-photocraft-nested-text/实施与验收.md。

目标仍在进行：两款引擎作为新增后端覆盖灵搭现有完整流程；保留 Photoshop / Illustrator；未测试和失败的流程不得记为完成。功能清单见 capability-matrix.json。

## 当前结论（2026-11-28，优先于下方历史进展）

独立分支已接通两引擎的合成小样导入、改字、字体、原生新增、项目恢复、预览、保存重开和JPG；VectorCraft追加受限图形目录/局部对照/隐藏/撤销/恢复/逐板交付，以及原文字/新增文字关联纯色直角矩形容器的移动缩放与原生同父堆叠顺序自动推荐/扩大。容器真实界面/项目恢复/当前图像素/原生重开及JPG通过；源码Photo追加PSD/PSB无画板及不重叠双同名画板的原生矩形/四角圆角容器自动推荐/扩大、手动及新增关联恢复/预览/重开/逐板JPG；提取容器仍待验证。Sparkit全量1133项Node回归通过。原生像素、结构通过与确定性审验不表示客户设计通过，也不能证明整体比Adobe更快或更好。

PhotoCraft源码补丁已实际编译，最新试验源码c82ca171673f0dda09b0c9a78f86916db349f076、development CPU CLI SHA256 `97B7CEDB502F46D9EBD4D12B87D1B4A3C3525BA4E72BAEC2EFDDDF63E0E2DA1F`。此前字体款式、锁定读取、逐板RPC及持久ID缺口已在该试验构建修复并经真实界面/原生重开复验。最终Clippy、Wasm23 crates+HEIF和panic_hunt通过；全包重跑因取消夹具时序失败，测试同步补丁a986bee后automation139项连续6轮通过，原失败与42忽略保持记录；release语料仍在编译。详见[source-build.md](source-build.md)。

**未替换D:/ArtCraft安装版；无显式配置时仍使用官方引擎。** 主进程设置检查与实际工作流已统一路径解析，开发进程可通过 `SPARKIT_PHOTOCRAFT_EXE` / `SPARKIT_VECTORCRAFT_EXE` 指定本机绝对EXE路径，调用方显式executable优先。实际默认工作流显式选取源码Photo的混排保存重开/JPG已通过；设置处理器的相同路径检查和失败不保存已测试。不能把这些测试说成整套main.cjs启动/授权/全部业务已经验收。Adobe默认路由保持；源码/语料与完整主程序验收后再决定正式交付方式。

最新真实证据（均在忽略work目录，不提交二进制/原稿/运行日志）：

| 范围 | 证据 |
| --- | --- |
| 最终源码双引擎组合、保存重开与预览像素 | work/evidence/combined-preview-1795805966691/verified.json |
| 最终源码Photo普通界面新增/移动重测/撤销/项目恢复/JPG | work/evidence/creation-ui-1795805966701/verified.json |
| 最终源码Photo实际助手改字+新增→最终JPG确定性审验 | work/evidence/assistant-final-photo-1795805993810/verified.json |
| 最终源码Photo双同名板/144dpi/持久ID/逐板JPG | work/evidence/creation-workflow/photocraft-jN9hmP/verified.json |
| Vector图形实际界面及当前图/JPG像素 | work/evidence/artwork-ui-1795805363270/verified.json |
| Vector图形和文字候选原生重开、来源/漏板/冲突拒绝 | work/evidence/artwork-1795805966700/verified.json |

SKU/赠品/产品、深层智能对象、完整多语言/自动布局路径、部分容器及复杂画板、真实Adobe格式往返保真、暂停恢复广度、性能和客户视觉验收仍未完成。集成分支未发布。下方内容保留早期失败和排查历史；判断当前结果应使用上述最新证据及实施记录。

工作树：`C:/Users/JC/.codex/worktrees/sparkit-artcraft-backends/PSD-Lingo`，分支 `codex/artcraft-backends`。起点 `fa555d7` / 0.3.111；已合入开发提交 `4c6b4f1`（本分支 `c5adf8f`），当前基线 0.3.112。软件功能开发聊天为 `01a21bc2-d20b-7022-8ebf-6d653bbddc55`，仅通过具体提交协调，不复制其未提交修改。

## 当前实现和证据

- 默认 `adobe`；设置页可选择 PhotoCraft / VectorCraft，并独立持久保存。导入文件和项目保留实际后端身份；`SPARKIT_BACKEND` 仅覆盖开发进程启动选择。
- 新增持久无界面引擎会话、真实元数据导入、renderer 导入合同、背景隐藏、批准文案计划、分流执行、原生副本保存和独立会话重开核对。源文件前后检查 SHA256；输出禁止覆盖；引擎仅向每次独立目录写入，再以排他复制交付。
- 中文/数字混合字号简单样本、UTF16 到 UTF8/码点边界、整数扩大样式映射测试通过。隐藏和清除文字的原生保存重开通过。
- 最近日志：`work/artcraft-regression.log`，1067 项 Node 回归全部通过（含原 Adobe 路由测试）。首次运行缺少忽略的本机 helper，8 项失败；在本工作树运行 `node services/build-helper.cjs` 补齐后复测通过。
- 真实引擎测试：`node --test tests/artcraft.runtime.cjs`。样本、哈希、before/after、执行收据存于 `work/evidence/runtime/`；这些包含每次唯一目录，不提交生成文件。
- 已查看最初两张 480×320 简单 JPG，文字/整数/小数层级显示正常；中文回退字形在两引擎间有区别。普通测试通过不能视为客户文件视觉验收，更不能证明优于 Adobe。

目前只接通部分共享入口。真实 Electron 已验证设置保存、首页导入、批准文案绑定、项目保存恢复及点击导出，证据 `work/evidence/ui-1795779448790/verified.json`。结构核验覆盖逐字符样式、位置、图层树和画板；JPG 从交付原生副本重开后生成。已查看前次 UI 导出 JPG 与 Unicode 样本，Emoji 在两引擎间有彩色/黑白差异，不能视为字体等价。多语言整批、最终审验、自动适配、字体替换、复杂混合属性、多画板完整流程、SKU、产品/赠品模板、容器、嵌套对象、取消/接续和 Adobe 重新打开新引擎输出，仍未完成整体验收。未接通的改动合同应拒绝，不能静默忽略；其他入口仍需逐项迁移并验证。此开发分支不可作为已完成版本发布。

## 引擎源码

官方可执行文件：`D:/ArtCraft/PhotoCraft/photocraft-cli.exe` 0.23.1；`D:/ArtCraft/VectorCraft/vectorcraft-cli.exe` 0.24.1。

完整源码存于忽略目录 `work/engines/`。源码归档和安装包哈希另见本机 `D:/Documents/ChatGPT/批量改字/outputs/ArtCraft评估-2026-11-27`。

PhotoCraft 源码归档 SHA256：`BC699D0F6E52B187B6B583961443D2692C87AECBFF00A060B78064A5F0BE4564`；VectorCraft：`EEC0F0CFBB97908B4AC2F80A5406E4FE7FE2E4C19EBD5B929003757C238D7EF2`。

PhotoCraft 本地源码基线提交 `d186edd9aefac4597c64c0026351d1414e000dc4`，锁定状态修补提交 `3e07eb21e61d52ce29b2011db8da3e4a2f74b815`。可移植补丁：`patches/photocraft/0001-inspect-locks.patch`。

复现：创建文字→`layer.setProps locked:true`→`doc.inspect`，官方 0.23.1 返回节点没有 locked/locks，证据 `work/evidence/locks/inspect-locks.json`。补丁增加本层锁定字段，适配层可据祖先链识别继承锁定。引擎本身已有锁定文字写入防线；当前不能宣称导入显示已修复。

Rust 1.95.0 已安装。源码测试尝试失败：缺 MSVC `link.exe`，日志 `work/photocraft-source-test.log`。Microsoft C++ Build Tools 官方安装程序已下载、Authenticode 验签 Valid；当前账户非管理员，已向用户说明需要系统管理员确认。补丁尚未编译/运行，不替换官方引擎、不标记通过。

## 后续验收门槛

每项流程记录：实际业务入口、输入结构/字体/哈希、批准来源、操作计划、输出/重开/样式和图像证据、失败/恢复、Adobe 回归与限制。将结构通过、图像已查看、设计通过、客户确认分别记录。软件本体缺陷提供最小复现、证据与补缺合同给功能开发聊天；收到可合并提交后复测。

## Adobe 小样与多画板发现

只读测试 `D:/PSD-Lingo/work/object-chain-native/source.psd` / `source.ai`，原件哈希未变化。两引擎均导入 3 个文字对象并完成结构保存重开，证据 `work/evidence/adobe/photocraft-1795779000668`、`vectorcraft-1795779001012`。VectorCraft 保存报告 brushes、graphic styles、部分文字属性、live effects、部分 swatches 丢失；因此不判定 AI 兼容验收通过。图层结构核对不覆盖所有矢量和非文字属性，不能证明无损。

新增 `tests/artcraft-boards.runtime.cjs`：VectorCraft 两个重名且不同尺寸画板各自导出 PNG，数量/路径/尺寸和源哈希通过，证据 `work/evidence/boards/vectorcraft-kN5dAa`；视觉验收仍待完成。PhotoCraft 当前官方二进制没有受限目录的逐画板导出 RPC，测试明确失败；多画板导入和制作在完整预览验收前拦截，避免只输出第一板。

PhotoCraft 新补丁 `patches/photocraft/0002-scoped-artboards.patch`（源码提交 `fd0ab98323b569d33c2c401e069a1da705777f9f`）增加 `doc.exportArtboards`，使用写目录能力、排他创建、重名安全文件名，并增加尺寸、越界及碰撞测试。rustfmt 语法解析通过；MSVC 缺失仍阻止编译，补丁和对应运行测试均未通过验收，未替换官方引擎。

最近验证：`node --test tests/*.test.cjs` 1067/1067；`node --test tests/artcraft.runtime.cjs tests/artcraft-unicode.runtime.cjs` 4/4；Electron 两引擎入口流程通过。多画板运行测试 1/2，PhotoCraft 因缺少上述 RPC 失败。以上不可合并表述为全部通过。

## 字体与排版续验

已补真实对齐、颜色、PPI/变换后的字号与行距，字体目录按后端隔离，接通普通单画布字体面板及共享交付核验。1067 Node 通过；8 项真实引擎运行测试通过，其中字体比例只验证内存修改。Electron 字体流程 VectorCraft 通过，PhotoCraft 因 font_style 保存重开丢失失败，因此整套 Electron 退出失败。最新证据 work/evidence/ui-1795780756728/verified.json。PhotoCraft 已写第三项源码补丁，仍未编译。透明原图在字体面板深色背景下难辨的本体缺陷，已合入功能开发提交 a95fd58（本分支 4a84eb1）；透明预览专项及实际 VectorCraft 字体流程复验通过，已查看棋盘背景截图。最新界面证据 work/evidence/ui-1795781149747/verified.json，PhotoCraft 原有失败仍保留。完整记录见 ../../practice-records/2026-11-27-artcraft-font-layout/实施与验收.md；全部功能目标仍未完成。

## 多画板预览续验

VectorCraft 正整数坐标、不重叠画板现已逐板导出并按原坐标合成完整透明预览；背景预览也覆盖所有画板，不再只显示首板。真实 Electron 验证两个重名异尺寸画板、整体330×110、逐板像素与独立导出相等、间隔透明、两板文字隐藏及源哈希，证据 work/evidence/overview/vectorcraft-RZlZfM/verified.json；已查看 comparison.png。负坐标、非整数、重叠和超1600万整体像素仍拒绝。PhotoCraft 缺RPC仍失败；多画板及偏移画板的制作导出仍有明确门禁，未声称完整流程通过。最新1068项Node及8项基础真实引擎运行通过，不代表多画板制作或客户成稿验收。

## 多画板制作与最终交付续验

上一阶段的正整数、不重叠画板制作门禁现已由逐板交付核验替代：VectorCraft 两画板普通改字、原生保存重开、逐板JPG/尺寸/SHA256与最终图片路由通过，真实界面导入/绑定/恢复/导出及字体切换第二板通过。PhotoCraft普通单画布与VectorCraft双板均已从实际助手侧栏完成导入、批准绑定、制作、最终JPG审验回包； actor和审验结论为确定性测试，不代表外部模型或客户设计通过。2600×200单画布交付缩为2400×185在两个引擎通过。原生警告仍严格拒绝；栅格导出仅接受明确的合层/JPG压缩提示，其余颜色/ICC/未知警告仍失败，提示保留于交付收据。1070项Node、8项基础引擎运行通过；默认字体界面整套仍因PhotoCraft font_style失败。多画板重名的共享本体分组遗漏已提交开发聊天修复，当前先拒绝漏覆盖合同。PhotoCraft多画板、负坐标/重叠/非整数与其他未接通业务仍未完成。详见 ../../practice-records/2026-11-27-artcraft-delivery/实施与验收.md。

## 重名画板共享修复已合入

13a8931→722a1b6，ef8cf0b→49587f2：Craft交付现在传递统一boardKey/boardId，保留原画板名；两个同名画板的实际助手侧栏交付与审验路由通过，字体面板选择/缓存/惰性查询也按身份，真实VectorCraft切换两块同名板及切回缓存通过。1078项Node和共享交付/字体切板Electron通过。详情与证据追加于上述交付验收记录。原PhotoCraft字体重开、源码编译及其他业务缺口不因此消失；未发布集成分支。

## 新增文字继续验收（2026-11-28）

本体2f454af已合入为e36c9e6，保留Craft路由并重建界面。真实VectorCraft助手现可在两块同名画板新增文字（第二板原为空）、保留旧文字、原生保存重开及逐板最终JPG交付审验；actor和审验结论仍为确定性测试。新增文字定位按实际可见轮廓测量，临时轮廓副本核对后删除，交付保留可编辑文字；常规已有文字的applyPreview仍沿用原有对象框定位，不能据新增文字专项宣称所有排版完全一致。

真实撤销/重做已通过，项目保存后立即重开连续复现工作记录actionSession竞态，恢复未通过；已交功能开发修复。PhotoCraft无画板PSD按统一canvas键而不伪造原生ID，但共享boardGroups尚丢失该键，助手最终导出被拒；此问题也已交接。PhotoCraft直接后台新增计划继续因font_style原生重开失败，未用前端问题掩盖引擎失败。1085项Node与8项基础引擎运行测试通过；完整目标仍未完成，未发布。详细证据见 ../../practice-records/2026-11-27-artcraft-creation/实施与验收.md。

## 保存恢复及canvas补丁复验（2026-11-28追加）

a27eff07→23bf3b7后，真实VectorCraft新增文字的立即保存/打开、撤销重做、批准来源恢复及普通运行到原生重开/JPG已通过；证据work/evidence/creation-ui-1795795825041/verified.json。a804fd8→ec6562b后，PhotoCraft普通改字助手完整交付恢复通过，work/evidence/assistant-photocraft-canvas-180d2626f2a946ee8e02e2bc76a64aff/verified.json。上述两项共享阻塞已消除。

PhotoCraft新增文字仍失败：浏览器批准框高度22，引擎实际栅格字形高24，且横坐标整数像素量化，与严格布局合同不符；诊断证据见新增文字验收记录最新追加。没有通过放宽校验掩盖差异，原有font_style保存重开丢失也仍在。1093项Node回归通过。未完成全部业务、未发布。

原生新增文字测量后台追加：previewCreations现在可返回真实引擎字形框及实际整稿PNG，保持原字号和批准区域，拒绝过小区域/伪造文案/源变化。实际两引擎测量验证通过，work/evidence/creation-measurement-1795797142056/verified.json；PhotoCraft测量提案可通过制作字形核验，但仍在font_style重开丢失处失败。此接口尚未接入业务预览，不能称PhotoCraft新增流程已修复；下一步需接通renderer/preload/IPC与实际助手预览。完整记录见新增文字验收记录最新追加。

## 原生预览业务接通（2026-11-28追加）

PhotoCraft仅含新增文字的计划现已从实际助手和普通界面取得原生测量/整稿PNG；当前图与引擎PNG像素完全一致，移动后重测、项目立即保存恢复和运行按钮提交实际字形框均通过。workspace摘要丢canvas键的独立修复0bc93b9→14ba0a2已合入并真实复验。1101项Node、VectorCraft助手/普通界面回归及工作记录Electron通过。

PhotoCraft制作仍因font_style重开丢失失败，不交付成功收据；同时绑定旧文字与新增文字、混合/隐藏/字体修改并用等组合计划仍待原生预览扩展。详情及失败历史见新增文字验收记录最新追加；所有流程完整目标仍未完成，本分支未发布。

## 组合原生预览续验

普通旧文字与新增文字共同绑定的PhotoCraft实际助手原生预览已通过像素核对，制作仍因font_style重开失败。后台预览与制作现共用源校验/执行代码；VectorCraft组合普通改字、新增、字体修改、隐藏/清除及混合价格分段已完成保存重开/JPG，重开PNG与预览像素相等。其他入口和复杂组合仍未全部验收。

PhotoCraft含清除的组合计划另发现运行时ID在重开时重编号：实际PSD持久lyid有保留，当前适配层尚未接入跨会话映射，因此严格核验继续拒绝，不能当成内容损坏或忽略ID放行。1101项Node及原新增后台回归通过；详细复现与边界见新增文字验收记录本轮追加。集成分支未发布。

## PhotoCraft 持久身份源码补丁（待编译）

新增 `patches/photocraft/0004-persistent-layer-identity.patch`，引擎源码提交 `2f6d87605ef6435d30144f4abab5b065ae1ca0e0`。节点返回导入的 `psdId`（新对象为 null）；文档返回 `psdExportLayerIds: [{id, psdId}]`，复用实际 PSD 保存器的同一分配函数，避免适配层按名称、顺序或猜测规则推算。分配表描述当前保存状态，不能把已删除层的持久 ID 复用误认为对象延续。表按运行时 ID 排序，以保持重复查询确定性。

源码新增导出器一致性和 inspect 身份专项，覆盖重名、重复导入 ID、新对象、删除、最大 u32 ID；rustfmt 与 diff 检查通过。尝试 `cargo test -p photocraft-io allocator_matches_actual_export_after_delete_and_creation` 仍在依赖构建阶段因缺 MSVC `link.exe` 失败，日志 `work/photocraft-identity-source-test.log`。测试未运行，补丁未编译、未替换安装引擎；适配层仍严格拒绝原有运行时 ID 不一致，尚未将该接口接入制作。font_style 丢失及全部业务验收仍未解决。

## PhotoCraft 设计候选原生预览复验

真实 renderer/preload/IPC 的 `design_layout` 新增文字候选现已完成缩小/扩大批准区域、原生 PNG 复审传输、接受、拒绝回滚、停止后丢弃在途候选和项目保存恢复后的像素一致性测试。批准区域缩小后仍按初始 sourceBox 制作的问题已交功能开发修复：e443e80→494c4d5；设计上下文丢 canvas 键由666ff08→b3c69d7修复。集成冲突保留 Craft backend/engine 路由，重建bundle，1111项Node通过。

证据 `work/evidence/craft-design-layout-1795801475994/verified.json`，已查看 `accepted-shrunk.png`，实际字形包含于当前批准区域，右对齐边缘误差≤1像素。先前1795801113257只验证传输而漏当前区域约束，新增严断言后1795801192098明确复现失败，均保留。确定性复审结论不等于外部模型或客户设计验收；本轮没有生产保存重开交付，PhotoCraft font_style/跨会话ID及完整业务仍未通过。暂停按现有安全边界允许在途动作结算，本轮取消断言针对 stopped，不宣称暂停会立即丢弃动作。

## PhotoCraft 栅格背景拆分容器续验

Photo试验CLI已接通纯色栅格矩形/圆角背景的识别、原生物化、调整、撤销重做、项目恢复、PSD/PSB原生保存重开及逐板JPG；真实UI覆盖无板PSD及两个同名完整画板，独立PSB原生专项验证保留另一板背景/文字。原始栅格与源文件保持，清理/形状仅写副本；受限父组/剪贴/跨板/指纹错误继续拒绝。证据与边界见实践记录。

新增文字与提取容器同时使用仍失败：两个共享虚拟ID分配器均生成-1，关联后严格校验拒绝，已报告功能开发聊天，等待独立补丁后复验。Vector的AI拆分入口保持不支持。不能据此认定全部流程完成。

上述虚拟ID冲突后续由共享9ae022d（本分支1f18fb4）修复并重建：真实UI两种创建顺序、原失败旧项目原样恢复、PSB双同名板迁移均已通过关联/项目恢复/当前原生像素/普通制作/保存重开/JPG，1139项Node通过。失败记录保留，最新证据和限定边界见capability-matrix.json的raster-container-extraction及实践追加记录；全部业务仍未完成。

## VectorCraft 混合文字缩放与锚点续验

适配层现按共享混合文字合同导入完整样式分段，每个批准span重复指定源字符的全部样式；缩放字号、显式行距与基线偏移，保留其他字符属性。用可丢弃轮廓测量真实字形，保持左/中/右水平锚点与原垂直基线。实际点文字/区域文字各三种缩放与锚点，重开逐字符样式、预览与重开PNG像素一致、另一同名画板保留及两板JPG通过；真实线程与区域溢出拒绝通过。原生测试证据见能力矩阵，不包含路径、变换或线程文字编辑验收。

实际助手入口、预览、撤销重做和项目恢复已执行，但仅混合修改时本体workflow仍禁用生成按钮；已报告功能开发聊天，待共享独立修复后重跑完整UI交付。失败1795811805799保留，不能把本轮原生测试当成UI全流程完成。PhotoCraft混合编辑尚未接通；Adobe分支保留，未调用Adobe或外部模型。

后续按钮补丁a90c1ba已合入ca885ee并重建。实际VectorCraft UI专项1795812384368及增加按钮复位检查的1795812457165完整通过助手修改、原生预览、撤销禁用/重做启用、项目恢复启用、恢复前后像素一致、普通生成按钮确认、原生保存重开与两同名画板JPG；源文件不变、errors为空。1147项Node通过。上述入口阻塞已关闭，保留旧失败作为历史；固定Photoshop的背景提示文案仍为独立剩余项。整体业务目标尚未完成，未发布。

## 两引擎设计候选到原生交付续验

VectorCraft独立新增文字已接通原生测量预览；此前只对关联容器的新增文字启用原生测量。缓存、草稿归属、批准文案/参数回包防改及Adobe分流沿原合同。真实renderer/preload/IPC对两引擎分别完成单600×400画板新增文字的设计候选接受、批准区域缩小/扩大、拒绝回滚、停止后丢弃在途结果、项目保存恢复，再经普通生成按钮原生保存重开与JPEG解码。批准候选/恢复/重开PNG像素一致，实际字形处于当前批准区域、右边缘误差≤1像素，源文件及批准文案保持。

最终证据Vector `work/evidence/craft-design-layout-1795812899299/verified.json`，Photo `work/evidence/craft-design-layout-1795812909492/verified.json`；1147项Node通过。确定性布局提案和复审仅验证流程与原生像素，不是外部模型效果或客户设计批准。完整SKU/赠品/嵌套/全部设计与性能等目标继续未完成，未发布。

## PhotoCraft 产品对应与完整画板查看

现有只读PSD/PSB索引、XLSX匹配与批准库可复用。新增Craft完整产品画板预览提供器：根据PSD持久board ID查找唯一PhotoCraft运行时对象，再逐项核对全部画板名称/完整范围；只导出所选原画板JPEG，不根据同名或列表顺序猜测。主进程产品预览入口已路由，原Adobe提供器保留。缓存含字节哈希与尺寸验证，损坏时重新原生生成，原稿/表格变化仍由原批准库拒绝。

真实PSD/PSB的库分析批准、原生导出和产品核对组件→真实preload/IPC→完整画板查看通过，包含两个同名不同范围/不同颜色画板、持久/运行时ID不一致、缓存去重/损坏重建/忙碌保护及表格漂移拒绝。证据 `work/evidence/craft-product-board-1795813506730/verified.json`，1149项Node通过。未验证完整main进程授权/设置启动，也未接通SKU改字/模板/赠品制作；不能将产品查看通过记为SKU全流程完成。

## PhotoCraft 产品文案接入（流程尚未完成）

新增独立产品文案提供器，复用现有表格批准和 productCopyPlan。PSD持久画板与文字ID映射到真实原生对象，以祖先画板证明归属，不用同名或文字框重叠猜测。执行前重读当前批准记录并完整重建计划；只修改批准字段，保留原图层名、完整原字符样式及左/中/右字形锚点，实际字形不得越出批准文案块。验证未修改对象结构、保存重开的完整原生快照，生成逐板JPG及原稿对照图。主进程已分流产品检查/执行/经核验副本复用，原Adobe提供器和旧续做记录保留。

真实PSD/PSB各三板（两板修改、一板跳过）通过六组原生样式/位置/重开/JPG专项；跳过板JPG完全相同、产品区域像素不变，伪造计划/旧表格/越界字形拒绝。实际renderer/preload/IPC配置→预览→共享交付操作→最终JPG visual/verify通过。但发现共享本体的产品扫描换ID清空撤销历史，以及普通项目打开未重建产品扫描目录，导致恢复后预览失败；已报功能开发聊天，等待独立补丁后复验。证据 `work/evidence/craft-product-copy-1795814644499/verified.json` 和 `psd/ui-verified.json`，1154项Node通过。完整main授权启动、撤销/项目恢复、模板/赠品、嵌套智能对象和完整SKU均未验收，未发布。

后续已合入共享e5d261a（本树2b2662a），实际PhotoCraft撤销/重做、普通项目打开后按当前批准重新扫描、保留扫描regions及新scanId、恢复预览像素相同均通过；真实表格漂移时拒绝恢复并保留当前工作区。最终证据 `work/evidence/craft-product-copy-1795815167225/psd/ui-verified.json`，1159项Node和VectorCraft新增文字历史/保存恢复UI回归通过。原同名不同ID画板的产品批准/原生扫描已成功，但共享计划仍因名称重复拒绝，`duplicate-name-verified.json`明确失败，已报本体分支另修。完整产品流程仍未完成，完整main授权启动、模板/赠品、嵌套智能对象和完整SKU继续待验。

## PhotoCraft普通画板、重名产品及release语料续验

共享9f21270→178add7已消除原位产品保留重名画板的阻塞；8b0ad1d→c72c769仅修正当前引擎/实际扫描范围文案。真实PhotoCraft产品专项 work/evidence/craft-product-copy-1795816495726 再次通过原生PSD/PSB、同名双板配置、undo/redo、普通保存打开后新扫描、相同预览及交付JPG；原失败证据保留，完整SKU/模板/赠品仍未完成。

新增services/artcraft/artboards.cjs接通真实顶层画板的复制、改名、反序排列、同模板不同批准文案及白色空板。保存前后核对完整原生快照，移动前与重开后逐板PNG完全一致，rename/arrange保留画板外对象；所有可见源文字先核对字体，拒绝静默替代。只有compose在移除原根对象后调整总画布，避免canvasSize扩展原Background。无真实画板的整画布转换及嵌套智能对象仍明确拒绝。

最终PSD work/evidence/craft-artboards-native-psd-1795816471338、PSB work/evidence/craft-artboards-native-psb-1795816495686：实际main.runArtboards/hydrate函数、真实renderer/preload/IPC的inspect/rename/arrange/configure/preview、undo/redo、普通保存打开及相同预览、export_files三板完整JPG审验传输通过。审验图dataURL逐字节等于交付目录JPG，回包中当前引擎文案也已断言；结论为确定性测试回包，不代表外部模型或客户视觉批准。显式PSD↔PSB转换及prepared图哈希篡改拒绝通过。已查看PSD compose的Approved A、Approved B及白色Blank三张实际图。

1165项Node回归通过，work/craft-artboard-final-node.log。Photo原release语料session81372已自然结束，退出0；45个测试目标7361通过、0失败、43忽略，work/photocraft-release-corpus.log及work/photocraft-release-corpus-verified.json。此证据补齐此前长期编译待定，独立四包debug6287项证据仍保留。没有替换正式安装引擎、调用Adobe/外部模型或发布集成版。全部现有业务目标继续未完成。

### PhotoCraft无画板PSD/PSB→多画板完整限定闭环

在8d6b834后新增原生整画布转换。nativeMetadata以raw完整层树证明没有真实画板后返回空原生画板目录及documentCanvas，复用现有templateId:null合同，不把canvas伪装成原生数字ID。每个批准副本建立透明画板，逐根原位复制并按真实树顺序一次移入，逐对象核对原名/属性/锁/子树及完整层顺序，再移除本会话原根对象；所有映射来自实际复制返回ID。Photo复制Background默认去掉位置锁，适配层按源locks恢复后才核对，未修改源。改字前原画布PNG与每个新副本PNG必须完全相同，防止分组改变合成。后续批准文案、移板/保存重开PNG、持久身份及逐板JPG核验沿用原防线。

最终PSD work/evidence/craft-artboard-canvas-psd-1795817036097（含原Background）、PSB work/evidence/craft-artboard-canvas-complex-psb-1795817055307（无Background透明源、65%透明度分组、隐藏且位置锁定红色图形）均通过未修改副本PNG与源像素相同、两个独立批准文案、白色空板、原生重开及JPG。实际renderer/preload/IPC configure→preview→undo/redo→普通保存打开相同预览→export_files三板完整JPG审验传输通过。审验收到原交付JPG字节，结论为确定性夹具；没有外部模型/客户视觉验收。另测30001×2空白输出auto实际选择PSB并保存重开/交付通过，显式PSD上限仍由既有计划拒绝。真实有板PSD回归work/evidence/craft-artboards-native-psd-1795816975711/ui-verified.json通过。

1166项Node通过work/craft-canvas-final-node.log。源哈希保持，正式安装引擎/原Adobe路径未改，未发布。嵌套智能对象、全部图层效果/混合/蒙版组合、SKU模板赠品、多语言批量、完整main授权及性能/客户视觉仍待接通或验收，主目标保持active。

### Craft普通文字批量替换

已接通source backend路由及scanId固定provider、真实CLI扫描/试改/应用/原生保存重开/逐板JPG、取消恢复；保留Adobe原provider及共享全部冲突防线。Photo PSD/PSB真实renderer/preload/IPC保存打开重扫和导出通过，证据work/evidence/craft-bulk-psd-1795818102087、craft-bulk-psb-1795818139444。共享恢复空copyAdjustment缺陷已合入独立补丁0d361cd后复验，1168 Node与36项冲突Electron通过。限定普通单字符样式，嵌套和混合样式未完成。Vector非空原生路径通过；空文字AI保存仍失败，源码读写修复正在编译，不记为完成。详细记录practice-records/2026-11-28-craft-bulk/实施与验收.md。未改正式引擎/调用Adobe/外部模型/发布集成版。

### VectorCraft源码空文字修复已完成限定复验

独立源码CLI SHA256 B8DD0BE04AEF3DD97CE2361DAF2CC7443704AA0226BC1AC298908C6CE07DEC0D；两补丁见patches/vectorcraft，1405项EPS与格式通过。五类独立空白文字的原生保存重开/全样式保留/再次写入通过work/evidence/vector-empty-1795819291407。最终bulk真实界面/项目恢复/全部JPG/空目标/取消恢复通过work/evidence/craft-bulk-ai-1795819327317；1170 Node通过。此前官方CLI空目标失败保留，源码仅显式环境路径使用。线程空白、完整Vector源码门禁与全部业务仍未完成；不据此声称全面优于Adobe或可正式交付。

### VectorCraft通用画板完整限定闭环

合入共享AI合同9108d0d→68a73c7，新增Vector原生通用画板提供器和按源格式路由，保留Photo/Adobe。只允许显式Craft Vector AI→auto/AI，不伪装PSD。复制用独立源会话原生移动生成预期，除真实重分配ID外全原生节点比较并建立递归映射，再核对原板/副本PNG；批准文案、最终范围、AI另开重读全snapshot、移动前/重开像素和逐板JPG均核验。隐藏/锁定、65%透明度矩形/分组、画板外对象有真实专项。

work/evidence/vector-artboard-native-1795820103890、vector-artboard-native-1795820184144：真实renderer/preload/IPC及实际main函数，inspect/rename/arrange/configure/preview、undo/redo、普通保存打开相同预览、export_files三板实际JPG精确字节审验传输通过。Photo既有PSD同链路回归work/evidence/craft-artboards-native-psd-1795820048591通过；1175 Node通过。详细记录practice-records/2026-11-28-vector-artboards/实施与验收.md。审验回包确定性；无Adobe/外部模型/客户视觉批准/发布。SKU模板、深层对象、全对象组合和完整main/源码门禁继续待完成。

### PhotoCraft 模板目录与共享计划中间里程碑

已接通真实PSD/PSB模板目录读取、采用画板过滤、稳定ID及嵌入式智能对象实际剪切/平移坐标，参考JPG有已知颜色/哈希/实际看图验证，共享模板计划生成和重建校验通过。分组范围读取原生layer.list，标明stored-content，不宣称为最终特效范围。独立读取器必须显式提供执行器，避免回落Adobe合成；默认Adobe路径及缓存ID算法保留。1182项Node通过，真实证据work/evidence/template-inventory-1795824646525/verified.json。本轮仅扫描/合同，模板合成、赠品、逐板成品及main/UI路由仍未接通，主目标继续active。详见practice-records/2026-11-28-craft-template-inventory/实施与验收.md。
### PhotoCraft 模板原生制作与价格重排

普通分组模板原生提供器已通过PSD/PSB的独立模板写入、跨文档复制完整样式/图形核对、旧区域替换、同名双板分别159/259、明确删除画板/skip不变、缺失价格及失效运算符清理、实时价格重排/有效符号居中、完整手动布局/伪斜体/0.5等比放置、全快照及整板PNG保存重开、逐板JPG交付。制作中取消无交付目录，原稿/模板哈希保持。1187 Node通过；work/evidence/template-inventory-1795825392341及template-price-1795825329564。本轮仍是原生提供器，main/renderer模板路由、赠品及嵌套模板/所有组合未完成；不标记全部SKU流程通过，未调用Adobe/外部模型/客户稿或发布。详见practice-records/2026-11-28-craft-template-compose/实施与验收.md。

### PhotoCraft 动态赠品原生提供器

PSD/PSB单赠品带说明/无说明、双赠品、空赠品共8条真实原生保存重开/整板像素/JPG通过，附取消与素材篡改拒绝。源码0013修复跨文档复制遗漏嵌入源字节，适配层用实际嵌入字节BLAKE3/长度/文件名及共享拓扑核对临时contentsID/UUID变化。1190 Node通过；证据work/evidence/template-gifts-1795827169817。main/UI模板流程、原位多槽位、复杂/多产品模板和Vector模板仍待验收，不算全部SKU通过。详见practice-records/2026-11-28-craft-template-gifts/实施与验收.md。

### PhotoCraft 普通分组模板界面闭环

已接通main inspect/configure/report/run与项目恢复。真实PSD/PSB两块同名板经renderer/preload/IPC、实际main函数、产品批准及附件解析完成配置、撤销重做、预览、保存打开、最终JPG传递和逐板实际赠品/背景像素验证；独立价格159/259、说明不跨产品、变更表格拒绝通过。源码0014修复有证明的精确形状导入；适配层补偿归组已发生的跨板平移。初版弱断言误报已在记录明确作废。有效证据work/evidence/template-ui-psd-1795828611007及template-ui-psb-1795828646276，详见practice-records/2026-11-28-craft-template-ui/实施与验收.md。完整启动/AgentIntegration、复杂模板、Vector模板、SKU/多语言与最终门禁仍待验收，原PS/AI保留，主目标active，不发布。

### PhotoCraft 原位赠品槽位及组合切换

原位普通像素槽位模板已通过PSD/PSB各6种赠品组合（共12条），包括双赠品、指定第一/第二赠品说明、同模板单赠品紧凑切换与空赠品清理；保留分隔符、原位文字及原图层名。两种格式的第二槽位取消、第二素材改写、说明溢出均拒绝且无交付目录。真实两块同名板renderer/preload/IPC及main函数、保存恢复和逐板两种赠品/背景实际像素、最终JPG原字节审验传输通过。证据template-slots-1795830359024、template-ui-psd-slots-1795829977790、template-ui-psb-slots-1795830128396；1190 Node通过。详见practice-records/2026-11-28-craft-template-slots/实施与验收.md。含智能对象原稿/模板、完整启动/助手、复杂组合、Vector模板及全部SKU/多语言仍未验收，原PS/AI路径保留，不发布。

### PhotoCraft 普通分组模板保留嵌入对象

原稿产品图、模板品牌及智能对象原赠品槽位已接通严格嵌入证明与保留：真实PSD/PSB各6组原生组合、取消/素材篡改/溢出防线，以及同名双板renderer/preload/IPC配置、撤销重做、项目恢复、逐板实际JPG通过。原稿顶部PNG像素、源字节BLAKE3/长度/名称、共享实例拓扑及独立对象身份均核对。引擎0015修复新源UUID与旧素材记录碰撞，最小复现先失败后通过；1193 Node及io1280通过，12忽略，完整语料尚在运行。最终证据template-slots-embedded-1795831974259、template-ui-psd-slots-embedded-1795832028134、template-ui-psb-slots-embedded-1795832059544。详见practice-records/2026-11-28-craft-template-embedded/实施与验收.md。此项只支持普通分组内未修改嵌入对象及已接通的槽位替换；嵌套模板编辑、整文档根、全部SKU/多语言、Vector模板及完整main/助手启动仍待完成，原Adobe保留，未发布。

## 嵌套与共享模板阶段验收

PhotoCraft递归模板执行已接通：双层共享智能对象模板的PSD/PSB双赠品、三层共享模板的PSD单赠品，均通过真实renderer/preload/IPC与实际main函数、同名双板独立价格、撤销重做/项目恢复、保存重开/逐板实际JPG。子PSB先独立重开核对结构和PNG，再回嵌；选定实例独立复制，未选共享实例与根外对象快照保持。双层PSB第二赠品中途取消/素材变化拒绝交付，原稿/模板哈希不变。证据template-ui-psd-slots-embedded-nested2-shared-1795833710884、template-ui-psb-slots-embedded-nested2-shared-1795833936524、template-ui-psd-embedded-nested3-shared-1795833867830。原生0016仅补既有内存复制命令授权，141 automation及严格Clippy/格式/层级/补丁重放通过，1196 Node通过。空赠品/其余组合、整文档根、全部效果/蒙版/分辨率、多模板/Vector/完整SKU/完整main助手启动与性能尚未完成，源码语料仍运行。不调用Adobe/模型/客户稿，不发布；详细记录practice-records/2026-11-28-craft-nested-template/实施与验收.md。
补充：双层共享PSD空赠品已通过，template-ui-psd-slots-embedded-nested2-shared-empty-1795834268121；配置相同仅1张代表预览，最终仍补齐两板JPG，逐板旧赠品像素为0、产品品牌保持。空赠品PSB及其余组合仍未验收。
## 整文档模板阶段验收

PhotoCraft已支持批准@document的PSD/PSB模板：批准编辑后原生一次性归组全部根层，完整子树顺序及整图PNG与归组前相同才允许复制。透明多根模板、组外独立标记、嵌套双赠品/品牌、真实renderer/preload/IPC及main实际函数、两同名板159/259/独立说明、撤销重做/项目恢复/保存重开与逐板JPG均通过；普通模板UI回归通过。证据template-ui-psd-slots-embedded-nested1-document-1795834643494、template-ui-psb-slots-embedded-nested1-document-1795834664042、template-ui-psd-1795834806151；1196 Node通过。原生画板/全部蒙版特效锁和分辨率、多模板路由、Vector模板及完整启动仍待验收，不代表全部SKU/客户视觉通过；无Adobe/模型/发布。记录practice-records/2026-11-28-craft-document-template/实施与验收.md。
## 多模板路由阶段验收

同文件双根与跨文件两模板，PSD/PSB四组真实renderer/preload/IPC+实际main流程通过；按源板收据逐板核对不同色标与159/259批准价格、说明、撤销重做/项目恢复、保存重开与JPG、源和全部模板哈希、缓存命中时第二模板变化拒绝。补正批准根删除共享引用后保留根的实例计数，以及跨文档复制只计选中批内共享；其余内容证明不放宽。1196 Node、双层共享PSB回归通过；证据与失败见practice-records/2026-11-28-craft-multi-template/实施与验收.md。多模板嵌套/整文档/多原稿组合、Vector及全部SKU仍未完成。完整原生release语料最终有vector块字节往返失败，已复现并单独修复中，绝不算全门禁通过；原Adobe保留，无发布。

## PhotoCraft 多图改字页面

新增独立 SKU 后端，PSD/PSB 两同名板、嵌套混合文字、空目标、相关写法批准、隐藏层、锁定拒绝、暂停/恢复/取消与实际页面→main工厂→原生重开/JPG通过。1220 Node及既有深层文字/共享SKU界面回归通过。视觉识别用真实JPG及确定性服务，完整main授权/外部模型/全部复杂组合未验收；AI不属于此PSD/PSB页面支持范围，Adobe工厂保留而未调用。证据与边界：practice-records/2026-11-28-craft-sku/实施与验收.md；整体目标未完成。

## 混合字符批量替换

PhotoCraft PSD/PSB 与 VectorCraft AI 已通过混合字号/颜色/字距/基线的实际查找替换页面、试改/应用/撤销重做/项目恢复、保存重开/JPG。逐字符样式和原变换核对、另一同名板像素保持、完整未修改对象范围核对均通过；修正Vector通用显示名误写入原生名称。1221 Node通过；嵌套/线程/复杂变换及完整main启动等仍未完成。记录practice-records/2026-11-28-craft-bulk-mixed/实施与验收.md。

## Vector 参考成稿阶段

新增原生参考成稿 provider：明确板索引复制参考混合文字/局部位置、逐项译文、调整/修订、未授权图形树及跳过板像素保持、保存重开/JPG、私有计划新实例恢复通过。真实组件+生产preload+实际main handler的唯一名称链路和main runtime可信重建通过；1222 Node通过。重名选择控件缺失及普通项目未存参考面板已交共享开发补缺，尚未通过；完整应用启动与复杂组合仍待完成。证据与边界practice-records/2026-11-28-vector-language-reference/实施与验收.md。
