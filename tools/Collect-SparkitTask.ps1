param(
    [string]$ProfileRoot,
    [string]$TaskId = 'e281ef4a-76fa-4976-b559-6201c3499e8c',
    [string]$OutputRoot = $PSScriptRoot,
    [string]$LogRoot = $PSScriptRoot,
    [switch]$NoDialog
)
$ErrorActionPreference = 'Stop'
trap {
    $_ | Out-String | Set-Content -LiteralPath (Join-Path $LogRoot 'collector-error.txt') -Encoding utf8
    if (-not $NoDialog) { try { Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show('取证未完成，请将脚本旁的 collector-error.txt 发给我。原软件及文件未被修改。','灵搭任务取证') | Out-Null } catch {} }
    exit 1
}
if ($PSVersionTable.PSVersion.Major -lt 7) { throw '需要实际运行在 PowerShell 7；无需重新安装，请选择已安装的 pwsh.exe。' }
if ($TaskId -notmatch '^[a-fA-F0-9-]{36}$') { throw '任务编号格式无效。' }
if (-not $ProfileRoot) {
    $default = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'PSD Lingo'
    if (Test-Path -LiteralPath (Join-Path $default "agent-tasks/$TaskId.json")) { $ProfileRoot = $default }
    else {
        if ($NoDialog) { throw '默认用户目录未找到指定任务，请用 ProfileRoot 指定含 agent-tasks 的软件数据目录。' }
        Add-Type -AssemblyName System.Windows.Forms
        $picker = [Windows.Forms.FolderBrowserDialog]::new()
        $picker.Description = '请选择软件数据目录（含 agent-tasks/work-records）；安装版通常是 %APPDATA%\PSD Lingo，便携版通常是 portable-data'
        $picker.SelectedPath = $default
        if ($picker.ShowDialog() -ne 'OK') { exit 2 }
        $ProfileRoot = $picker.SelectedPath
    }
}
$ProfileRoot = [IO.Path]::GetFullPath($ProfileRoot)
if (-not (Test-Path -LiteralPath (Join-Path $ProfileRoot 'agent-tasks') -PathType Container)) { throw '所选目录没有 agent-tasks，不是任务数据目录。' }
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
public static class SparkitEvidenceJson {
    public static string Clean(string text) {
        JsonNode root = JsonNode.Parse(text, null, new System.Text.Json.JsonDocumentOptions { MaxDepth = 1024 });
        if (root == null) return "null";
        var stack = new Stack<JsonNode>(); stack.Push(root);
        while (stack.Count > 0) {
            var node = stack.Pop();
            if (node is JsonObject obj) {
                var keys = new List<string>(); foreach (var p in obj) keys.Add(p.Key);
                foreach (string k in keys) {
                    bool giftToken = k == "token" && obj[k] is JsonValue gv && gv.TryGetValue<string>(out var gt) && (gt == "name" || gt == "value") && obj.ContainsKey("sourceStart");
                    if (!giftToken && Regex.IsMatch(k, "^(api_?key|authorization|password|passwordProof|access_?token|refresh_?token|id_?token|token|clientSecret|secretKey|privateKey|credentials|encrypted|lease|signature|spki)$", RegexOptions.IgnoreCase)) { obj[k] = "[credential omitted]"; continue; }
                    if (obj[k] is JsonValue v && v.TryGetValue<string>(out var s)) obj[k] = CleanString(s);
                    else if (obj[k] != null) stack.Push(obj[k]);
                }
            } else if (node is JsonArray arr) {
                for (int i=0;i<arr.Count;i++) {
                    if (arr[i] is JsonValue v && v.TryGetValue<string>(out var s)) arr[i] = CleanString(s);
                    else if (arr[i] != null) stack.Push(arr[i]);
                }
            }
        }
        return root.ToJsonString(new System.Text.Json.JsonSerializerOptions { MaxDepth = 1024 });
    }
    private static string CleanString(string s) {
        if (s.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return "[inline binary omitted; characters=" + s.Length + "]";
        return Regex.Replace(s, @"gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|\bsk-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~-]+", "[credential omitted]", RegexOptions.IgnoreCase);
    }
}
'@
$out = Join-Path ([IO.Path]::GetFullPath($OutputRoot)) ('任务取证-' + $TaskId.Substring(0,8) + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Path $out | Out-Null
$manifest = [Collections.Generic.List[object]]::new()
$warnings = [Collections.Generic.List[string]]::new()
$copied = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
function Export-JsonEvidence([string]$File) {
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return }
    $File = [IO.Path]::GetFullPath($File)
    $rel = [IO.Path]::GetRelativePath($ProfileRoot,$File)
    if ($rel.StartsWith('..') -or [IO.Path]::IsPathRooted($rel) -or [IO.Path]::GetExtension($File) -ne '.json') { throw '拒绝读取资料目录之外或非JSON文件。' }
    $walk = Get-Item -LiteralPath $File
    while ($walk -and $walk.FullName -ne $ProfileRoot) {
        if ($walk.Attributes -band [IO.FileAttributes]::ReparsePoint) { $warnings.Add("跳过链接：$rel"); return }
        $walk = if ($walk -is [IO.FileInfo]) { $walk.Directory } else { $walk.Parent }
    }
    if (-not $copied.Add($File)) { return }
    try {
        $stable = $false
        for ($attempt=0;$attempt -lt 2;$attempt++) {
            $before = Get-Item -LiteralPath $File
            $bytes = [IO.File]::ReadAllBytes($File)
            $after = Get-Item -LiteralPath $File
            if ($before.Length -eq $after.Length -and $before.LastWriteTimeUtc -eq $after.LastWriteTimeUtc) { $stable=$true; break }
        }
        if (-not $stable) { throw '文件正在变化，本次未取得稳定快照；没有暂停原任务' }
        $clean = [SparkitEvidenceJson]::Clean([Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xfeff))
        $dest = Join-Path $out ('records/' + $rel)
        New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
        [IO.File]::WriteAllText($dest,$clean,[Text.UTF8Encoding]::new($false))
        $manifest.Add(@{file=$rel;sourceBytes=$bytes.Length;sourceSha256=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes));collectedSha256=(Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash;capturedAt=[DateTime]::UtcNow.ToString('o')})
    } catch { $warnings.Add($rel + ': ' + $_.Exception.Message) }
}
function Export-JsonDirectory([string]$Dir) {
    if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { return }
    $queue = [Collections.Generic.Queue[string]]::new(); $queue.Enqueue($Dir)
    while ($queue.Count) {
        $current=$queue.Dequeue()
        if ((Get-Item -LiteralPath $current).Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        foreach ($f in Get-ChildItem -LiteralPath $current -File -Filter *.json) { Export-JsonEvidence $f.FullName }
        foreach ($d in Get-ChildItem -LiteralPath $current -Directory) { if (-not ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $queue.Enqueue($d.FullName) } }
    }
}
$tasks = @{}
foreach ($f in Get-ChildItem -LiteralPath (Join-Path $ProfileRoot 'agent-tasks') -Filter *.json -File) {
    if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    try { $t=Get-Content -LiteralPath $f.FullName -Raw | ConvertFrom-Json -AsHashtable -Depth 1024; if ($t.id) { $tasks[$t.id]=@{value=$t;file=$f.FullName} } } catch { $warnings.Add('任务目录读取失败：'+$f.Name) }
}
if (-not $tasks.ContainsKey($TaskId)) { throw "未找到任务 $TaskId；请确认选择了出错设备对应的软件数据目录。" }
$ids = [Collections.Generic.HashSet[string]]::new(); [void]$ids.Add($TaskId)
$owners = [Collections.Generic.HashSet[string]]::new(); [void]$owners.Add($TaskId)
do {
    $count=$ids.Count
    foreach ($id in @($tasks.Keys)) {
        $t=$tasks[$id].value
        if ($ids.Contains($id) -or ($t.executionScope -and $owners.Contains([string]$t.executionScope)) -or ($t.continuedFrom -and $ids.Contains([string]$t.continuedFrom))) {
            [void]$ids.Add($id)
            if ($t.executionScope) { [void]$owners.Add([string]$t.executionScope); if ($tasks.ContainsKey([string]$t.executionScope)) { [void]$ids.Add([string]$t.executionScope) } }
            if ($t.continuedFrom -and $tasks.ContainsKey([string]$t.continuedFrom)) { [void]$ids.Add([string]$t.continuedFrom) }
        }
    }
} while ($ids.Count -ne $count)
foreach ($id in $ids) {
    if (-not $tasks.ContainsKey($id)) { continue }
    Export-JsonEvidence $tasks[$id].file
    Export-JsonDirectory (Join-Path $ProfileRoot "agent-context/$id")
    Export-JsonDirectory (Join-Path $ProfileRoot "artboard-compositions/$id")
}
foreach ($owner in $owners) {
    $scope=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($owner))).ToLowerInvariant()
    Export-JsonDirectory (Join-Path $ProfileRoot "agent-context/result-context/$scope")
}
$entries=Join-Path $ProfileRoot 'work-records/entries'
if (Test-Path -LiteralPath $entries) {
    foreach ($f in Get-ChildItem -LiteralPath $entries -File -Filter *.json) {
        if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        try {
            $r=Get-Content -LiteralPath $f.FullName -Raw | ConvertFrom-Json -AsHashtable -Depth 1024
            if (-not $r.taskId -or -not $ids.Contains([string]$r.taskId)) { continue }
            Export-JsonEvidence $f.FullName
            foreach ($key in 'before','after','input','result','agent') {
                if ($r[$key] -is [string] -and $r[$key] -match '^[a-f0-9]{64}$') { Export-JsonEvidence (Join-Path $ProfileRoot ('work-records/states/'+$r[$key]+'.json')) }
            }
        } catch { $warnings.Add('工作记录读取失败：'+$f.Name) }
    }
}
$summary=@{schema=1;taskId=$TaskId;relatedTaskIds=@($ids);at=[DateTime]::UtcNow.ToString('o');profile=$ProfileRoot;powerShell=$PSVersionTable.PSVersion.ToString();sourceArtworkIncluded=$false;enginesStarted=$false;networkRequests=0;files=@($manifest);warnings=@($warnings)}
$summary | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $out 'manifest.json') -Encoding utf8
@'
此包包含选定任务及接续任务的需求、补充、授权、工具参数/结果/错误、修改计划和关联工作记录快照。
文字和本地路径会保留，请仅私下发回；已按字段移除凭据和内联二进制图片。不包含PSD/PSB/AI/XLSX源文件，也不自动上传。
仅获取生成时的磁盘快照，非跨文件事务快照；动态文件/未取得项见manifest.json warnings。
没有启动软件或引擎，没有网络访问，没有暂停、终止、修改原任务或重跑制作。
源文字样式变化的具体属性，若旧版本没有写入比较前后描述，则本包可能仍缺失；不能从错误文字猜测原因。
'@ | Set-Content -LiteralPath (Join-Path $out '说明.txt') -Encoding utf8
$zip=$out+'.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($out,$zip)
$receipt=@{zip=$zip;sha256=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash;files=$manifest.Count;warnings=$warnings.Count}
$receipt | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $LogRoot 'collector-result.json') -Encoding utf8
Write-Output ($receipt | ConvertTo-Json)
if (-not $NoDialog) { Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show("已完成。请把此ZIP私下发回：`n$zip`n记录数：$($manifest.Count)，未取得项：$($warnings.Count)（见清单）。",'灵搭任务取证') | Out-Null }
