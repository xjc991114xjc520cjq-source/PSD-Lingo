// Generate a self-contained repair command from a previously SHA-verified app.
// Pin its code, seal and native helpers; never trust metadata supplied by a target.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),exec=promisify(execFile);
const quote=value=>"'"+value.replace(/'/g,"'\\''")+"'";
async function generate(app,out){
 if(process.platform!=='darwin')throw Error('Generate on Mac from the original verified bundle');
 const plist=path.join(app,'Contents/Info.plist'),read=async key=>(await exec('/usr/libexec/PlistBuddy',['-c','Print :'+key,plist])).stdout.trim();
 const identifier=await read('CFBundleIdentifier'),version=await read('CFBundleShortVersionString');if(identifier!=='com.sparkit.desktop')throw Error('Wrong product');
 await exec('/usr/bin/codesign',['--verify','--deep','--strict',app]);
 const files=['Contents/Info.plist','Contents/MacOS/Sparkit','Contents/_CodeSignature/CodeResources','Contents/Resources/app/main.cjs','Contents/Resources/app/bin/sparkit-device','Contents/Resources/app/bin/codex/bin/codex'];
 const hashes={};for(const relative of files)hashes[relative]=crypto.createHash('sha256').update(await fs.readFile(path.join(app,relative))).digest('hex');
 const checks=Object.entries(hashes).map(([relative,hash])=>`check_hash ${quote(relative)} ${quote(hash)}`).join('\n');
 const script=`#!/bin/zsh
set -eu
set -o pipefail
fail(){ print -r -- "未完成：$1" >&2; print -r -- '请保留本窗口的完整输出；不要关闭系统安全检查或反复重装。' >&2; exit 1; }
print -r -- ${quote('Sparkit '+version+' · 首次启动助手（Apple 芯片 Mac）')}
[[ "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null)" == '1' ]] || fail '此软件包用于 Apple 芯片 Mac，Intel Mac 需要对应安装包。'
CHECK_ONLY=0
if [[ "\${1:-}" == '--no-launch' ]]; then CHECK_ONLY=1; shift; fi
(( $# <= 1 )) || fail '参数过多。只需运行本脚本，再在窗口里选择 Sparkit.app。'
APP="\${1:-}"
if [[ -z "$APP" ]]; then
 print -r -- '请选择已复制到硬盘的 Sparkit.app（通常在“应用程序”）；取消选择不会修改任何文件。'
 APP=$(/usr/bin/osascript -e 'POSIX path of (choose file of type {"com.apple.application-bundle"} with prompt "选择已复制到硬盘的 Sparkit.app；不要选择 DMG 内的副本" default location (path to applications folder))') || fail '未选择应用，已停止。需要时可重新运行。'
fi
APP="\${APP%/}"
[[ -d "$APP" && ! -L "$APP" ]] || fail '没有找到应用，或选择的是符号链接。请重新选择实际的 Sparkit.app。'
APP="\${APP:A}"
[[ -w "$APP" ]] || fail '所选应用位于只读磁盘或没有写入权限。请先把它拖到自己的“应用程序”文件夹，再重新选择。'
ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist") || fail '应用信息读取失败。'
VERSION=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP/Contents/Info.plist") || fail '版本读取失败。'
[[ "$ID" == ${quote(identifier)} && "$VERSION" == ${quote(version)} ]] || fail ${quote('请选择 Sparkit '+version+'；本工具与此版本绑定。其他版本请使用随对应版本发布的助手。未修改应用。')}
/usr/bin/codesign --verify --deep --strict "$APP" || fail '签名完整性失败；未修改隔离属性，请重新取得原包。'
check_hash(){
 local file="$APP/$1" expected="$2" actual
 [[ -f "$file" && ! -L "$file" ]] || fail '关键文件不存在或为符号链接。'
 actual=$(/usr/bin/shasum -a 256 "$file") || fail '文件校验失败。'
 [[ "\${actual%% *}" == "$expected" ]] || fail '文件不属于绑定的测试包；未修改隔离属性。'
}
${checks}
print -r -- "校验通过，仅处理：$APP"
ATTRIBUTES=$(/usr/bin/xattr -r "$APP") || fail '无法读取应用属性。'
if [[ "$ATTRIBUTES" == *com.apple.quarantine* ]]; then
 /usr/bin/xattr -dr com.apple.quarantine "$APP" || fail '无法处理所选应用的下载隔离。请确认应用已复制到可写位置；公司管理策略限制需联系管理员。'
fi
/usr/bin/codesign --verify --deep --strict "$APP" || fail '处理后的签名检查失败。'
if [[ "$CHECK_ONLY" == '1' ]]; then print -r -- 'SPARKIT_REPAIR_CHECK_OK'; exit 0; fi
/usr/bin/open "$APP" || fail '系统未能打开应用，请保留错误信息。'
print -r -- '已完成校验并发起打开灵搭 Sparkit。以后从这个位置正常打开，后续使用软件内更新。'
print -r -- '这只处理您选择的应用，不代表 Apple 公证；如果仍无法打开，请保留本窗口的完整输出。'
`;
 await fs.mkdir(out,{recursive:true});const command=path.join(out,'Sparkit-首次启动修复.command');await fs.writeFile(command,script,{mode:0o755});await fs.chmod(command,0o755);
 const manifest={identifier,version,hashes,commandSha256:crypto.createHash('sha256').update(script).digest('hex'),appleNotarized:false};await fs.writeFile(path.join(out,'startup-repair-manifest.json'),JSON.stringify(manifest,null,2));
 const guide=`灵搭 Sparkit ${version} · 新 Mac 首次安装步骤（Apple 芯片）

这份工具可以复制到其他 Apple 芯片 Mac，也可放在任意可读文件夹。不要把 ZIP 里的脚本直接拖到终端，请先解压。无需开发者账号、Xcode 或命令行开发工具。

1. 打开 Sparkit ${version} 的 DMG，把 Sparkit.app 拖入“应用程序”。也可以放在自己的可写硬盘文件夹。等复制完成；不要选择 DMG 内的应用副本。
2. 解压本 ZIP。脚本自己也可能被双击拦截，所以统一采用下面的终端入口，不需要尝试双击脚本。
3. 打开“终端”（可在启动台搜索“终端”）。复制下一行，粘贴到终端，但先不要按回车。zsh 后必须有一个空格：

/bin/zsh${' '}

4. 把解压后的“Sparkit-首次启动修复.command”拖进终端窗口（不要拖 ZIP、文件夹或 Sparkit.app），然后按回车。终端会自动填入并转义脚本实际路径，不需要输入用户名、磁盘名称或文件夹路径。
5. 弹出选择窗口后，选择第 1 步复制到硬盘的 Sparkit.app，点击“打开”。等待校验完成，助手将处理这一份应用并发起打开。
6. 以后从“应用程序”或您选择的文件夹正常打开 Sparkit。更新使用软件内“检查更新”，一般不需要再运行此工具。每台新设备首次安装按同样步骤操作即可。

看见报错怎么办
- not a directory：通常是 /bin/zsh 后没有空格。重新输入 /bin/zsh 加一个空格，再拖入脚本。
- can't open input file：脚本未解压、已移动，或拖错了项目。重新从当前 Finder 窗口把解压后的 .command 拖入终端；不要复用别人的固定路径。
- 取消选择：不会修改文件，重新运行即可。
- 选择窗口没有出现：终端重新输入 /bin/zsh 加空格，拖入 .command，再加一个空格，拖入硬盘上的 Sparkit.app，最后按回车。这种方式直接指定应用，也不需要手写路径。
- 只读／无写入权限：先把 Sparkit.app 复制到自己的可写硬盘文件夹，再选择它。
- 产品／版本不匹配：本工具只认 ${version} 的原始发布包。使用对应版本的助手，不能跳过校验。
- 签名／摘要失败：停止运行，重新下载原始安装包；不要手动关闭校验。
- 校验通过后仍打不开：保留终端完整输出和系统弹窗。受管理的公司设备、其他系统权限问题或损坏文件仍可能需要单独处理，不能保证所有系统策略下都能启动。

作用范围：先检查产品 ID、版本、完整性签名和绑定关键文件 SHA256，通过后只移除所选 Sparkit.app 的下载隔离属性。不会关闭 Gatekeeper、重新签名、修改账号／项目／钥匙串或处理其他应用。其他属性保留。本工具不是 Apple 签名公证，也不会要求管理员密码。
`;
 await fs.writeFile(path.join(out,'启动修复说明.txt'),guide);
 const zip=new(require('jszip'))();zip.file(path.basename(command),script,{unixPermissions:0o100755});zip.file('启动修复说明.txt',guide,{unixPermissions:0o100644});zip.file('startup-repair-manifest.json',JSON.stringify(manifest,null,2),{unixPermissions:0o100644});
 await fs.writeFile(path.join(out,'Sparkit-Mac-启动修复.zip'),await zip.generateAsync({type:'nodebuffer',platform:'UNIX',compression:'DEFLATE'}));
 return {command,...manifest};
}
if(require.main===module)generate(path.resolve(process.argv[2]),path.resolve(process.argv[3])).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={generate};
