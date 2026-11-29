# 无现成赠品说明层：Craft补齐与实机验收

用户截图表明助手仅提供补模板或取消发货说明，原因是赠品imageNote合同只接受同组已有原型。已合入共享提交13225aeb，并补齐Craft两条赠品执行路线。整体全功能目标仍暂停，本次仅处理说明缺口。

## 能力与约束

现有独立小字原型继续使用；可从同一模板子文档、赠品容器外的保留独立小字复制样式（createFrom）；可明确真实字体款式、字号、颜色、行距、字距、局部批准区域后直接新增可编辑文字（create）。新模式需明确gap，说明仅取当前产品批准note。空值不创建且不串用上一产品。不得借名称大字猜样式、自动缩字、截断或放宽批准区域。

Photo使用type.create，Vector使用text.create，解析真实字体后再修改副本；创建返回身份唯一，移入实际赠品组，核验文案、归属、样式、字体和最终实际字形。CRLF仅按现有文字合同规范为LF。来源donor保留，不进入删除集。正常组合和原位槽位均接通；最终位置核对实际glyph在批准create.box和原槽位内。原稿不写入。

## 实际证据

- 低层PSD、PSB、AI：work/evidence/created-caption-1795933649929/verified.json。真实安装字体、RGB、字号12、行距15、字距10、居中、CRLF多行、原生保存重开像素一致；缺失精确字体在新增前拒绝，层目录不变。
- Photo双嵌套PSB显式创建：work/evidence/template-ui-psb-nested2-1795933701402/verified.json。
- Photo双嵌套PSB槽位+样式donor：work/evidence/template-ui-psb-slots-nested2-1795933725632/verified.json。
- Photo双嵌套PSB槽位+显式创建：work/evidence/template-ui-psb-slots-nested2-1795933803032/verified.json。
- Vector AI显式创建：work/evidence/vector-template-ui-group-gifts-1795933701434/verified.json。
- Vector AI槽位+样式donor：work/evidence/vector-template-ui-group-slots-1795933725665/verified.json。
- Vector旧原型回归：work/evidence/vector-template-ui-group-gifts-1795933803064/verified.json。

完整UI经真实renderer/preload/IPC、实际main run/hydrate函数、真实映射存储与Craft执行器，覆盖配置、undo/redo、磁盘项目恢复、同名双板独立价格、首产品Special/次产品空说明、真实原生保存重开与各板JPG，源文件哈希不变。donor场景保留Style donor且数量核对。检查过Photo/Vector最终board-0.jpg：说明位于自身图片下方，独立可见。审验回包为确定性测试；不是外部模型视觉验收。截图中的客户模板未提供，不声称客户整批已完成。

1294项Node全部通过，日志work/token-efficiency/caption-all-node.log。修复前实机失败见work/token-efficiency/missing-caption-before.log。

## 交付与复测

集成补丁累计包含此前token输入优化；main与renderer同时替换，两个引擎EXE不需要更换，隔离稳定更新通道。退出后覆盖原集成包app目录，保留portable-data和项目。重新打开原项目，向原助手说明“保留发货说明，使用新增说明能力继续；不要省略说明”，由新合同补齐明确样式。旧线程若已等待问题，用补充输入表达保留说明，不选择原来的取消选项。字体样式确实无法判断时，只询问样式，不再要求重做模板。

正式分支已收到共享修复并独立负责Adobe原生及正式发布；本轮不调用Adobe、不调用外部模型、不发布稳定版。正式公开状态不可用本Craft证据替代。

## 集成包验收

实现提交e2dd843；累计补丁outputs/Sparkit-ArtCraft-gift-caption-e2dd843.zip，SHA256 49BC3B272BEBF057CAC41563070A4A1FFB9E4C2B4521BDF77BDB8906B6692E2C。ZIP内两文件哈希与长度验证通过，新合同revision/新增caption模块/结果分页均存在，稳定更新URL为空；见work/token-efficiency/caption-zip-verified.json。

完整打包main+renderer已实际启动、窗口可见、重复实例退出、正常关闭及同profile重开通过，证据work/package-gift-caption-startup-20261129/verified.json；不是单独BrowserWindow模拟主程序。包内基础版本号维持0.3.112。未更换两套引擎EXE。
