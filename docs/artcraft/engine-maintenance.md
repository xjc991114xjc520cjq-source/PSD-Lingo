# Sparkit 引擎维护通道

修改版创建与维护：Sparkit 项目维护者，GitHub 账号 `xjc991114xjc520cjq-source`。

原版版权署名按各项目 NOTICE 保留：

| 引擎 | 原版作者 | 网站 | 开源源码 |
|---|---|---|---|
| PhotoCraft | ArtCraft Team and the PhotoCraft contributors | https://getartcraft.com/apps/photocraft | https://github.com/storytold/photocraft |
| VectorCraft | ArtCraft Team and the VectorCraft contributors | https://getartcraft.com/apps/vectorcraft | https://github.com/storytold/vectorcraft |

原版为 MIT OR Apache-2.0 双重许可。修改包保留 LICENSE-MIT、LICENSE-APACHE、NOTICE、第三方归属，以及 SPARKIT-NOTICE.txt。此为非官方修改发行版，原版名称和标志的权利归原权利人。修改源码随每个版本公开提供，不能只提供未修改的上游链接。

## 客户端行为

0.3.121 起，启动、回到窗口及每五分钟检查独立 `sparkit-engine-channel/engines.json`。该通道不占用应用的 GitHub Latest。两引擎原版更新服务继续关闭。

ES256 使用独立于客户端更新和授权的引擎签名密钥。客户端固定公钥、仓库、通道身份和 URL 白名单；验证签名、单调清单序号、上游版本与 Sparkit 维护修订，禁止回退及替换同版本资产。404 表示尚未公开，不误报引擎初始化失败。

通过当前 CLI 与桌面 EXE 的哈希识别安装版本；不认识的程序不虚报为旧版本。文件未变化时复用哈希缓存。发现更新将窗口恢复至前台并弹出确认框，可分别选择引擎或稍后提醒。相同更新不会每五分钟重复抢焦点；稍后提醒延迟三十分钟。离线保留已验证清单。

确认后先下载校验，再流式解压和逐文件核验、CLI 身份探测，在新版本目录中完成安装，最后更新已保存 CLI 路径。旧目录保留。运行中的制作任务禁止激活新路径，不杀引擎或 Adobe 进程；任何设置切换仍走原有空闲保护。CLI 补丁号与包含桌面外壳的维护包版本独立。

## 准备与发布

1. 在专用暂存目录准备两个 EXE、全部所需许可证和 NOTICE，不直接打包用户安装目录及 portable-data。
2. 以实际修改源码生成对应 source.zip；桌面应用启用 sparkit-engine feature，保留构建说明与许可。维护私钥保存在仓库外，不提交或打包。
3. `node server/tools/prepare-engine-channel.cjs 本机配置.json` 生成不可变下载包、对应源码、签名 engines.json 及 SHA256SUMS.txt。
4. 本机归档并完成后台验证后，设置 GH_CLI_PATH，通过 PowerShell 7 执行 `node server/tools/publish-engine-channel.cjs 归档目录`。先校验不可变资产并公开版本，再更新独立通道。所有引擎 Release 均 `latest=false`。
5. 发布后从公开 URL 下载 engines.json 验签，核对所有公开资产的长度、SHA256 及对应源码；客户端须完成真实 IPC 接通验证。准备成功不等同已公开。

首发包含优化的 GNU dev profile 桌面程序（保留调试信息），以及已经验证的 Photo CLI 补丁 18 / Vector CLI 补丁 7；完整包维护修订为 Photo 19 / Vector 8。没有重编 CLI 或修改渲染／导出算法。本轮后台测试不替代客户设计稿视觉验收、完整上游测试或 WASM 验收。
