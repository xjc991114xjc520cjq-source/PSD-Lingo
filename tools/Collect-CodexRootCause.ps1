param([string]$PackageRoot,[switch]$NoDialog)
$ErrorActionPreference = 'Stop'
trap {
    $_ | Out-String | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'collector-error.txt') -Encoding utf8
    exit 1
}
if ($PSVersionTable.PSVersion.Major -lt 7) { throw '请使用 PowerShell 7 运行。' }
if (-not $PackageRoot) {
    Add-Type -AssemblyName System.Windows.Forms
    $taskPicker = [System.Windows.Forms.FolderBrowserDialog]::new()
    $taskPicker.Description = '选择故障电脑上的 Sparkit-ArtCraft 软件目录（内含 app 和 portable-data）'
    if ($taskPicker.ShowDialog() -ne 'OK') { return }
    $PackageRoot = $taskPicker.SelectedPath
}
$taskRoot = [IO.Path]::GetFullPath($PackageRoot)
$taskExe = Join-Path $taskRoot 'app/PSD Lingo.exe'
if (-not (Test-Path -LiteralPath $taskExe)) { throw '所选文件夹没有 app/PSD Lingo.exe。' }
$taskOut = Join-Path $PSScriptRoot ('取证结果-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $taskOut | Out-Null
$taskOS = Get-CimInstance Win32_OperatingSystem
$taskMemory = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction SilentlyContinue
$taskProcesses = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match 'codex|photocraft|vectorcraft|PSD Lingo|Photoshop|Illustrator' } | Select-Object Id,ProcessName,PrivateMemorySize64,WorkingSet64,HandleCount)
$taskEvents = @()
foreach ($taskFilter in @(
    @{LogName='Application';Id=1000,1001;StartTime=(Get-Date).AddDays(-3)},
    @{LogName='System';Id=2004;StartTime=(Get-Date).AddDays(-3)}
)) {
    foreach ($taskEvent in @(Get-WinEvent -FilterHashtable $taskFilter -MaxEvents 200 -ErrorAction SilentlyContinue)) {
        [xml]$taskXml = $taskEvent.ToXml()
        $taskFields = @{}
        foreach ($taskField in $taskXml.Event.EventData.Data) {
            if ($taskField.Name -match '^(AppName|ModuleName|ExceptionCode|ProcessId|ProcessCreationTime|ProcessName|SystemCommitLimit|SystemCommitCharge|PhysicalMemorySize|PhysicalMemoryUsage|PagedPoolUsage|NonPagedPoolUsage|Process_[0-9]+_(Name|CommitCharge))$') {
                $taskValue = [string]$taskField.'#text'
                if ($taskField.Name -match 'Name$') { $taskValue = [IO.Path]::GetFileName($taskValue) }
                $taskFields[[string]$taskField.Name] = $taskValue
            }
        }
        if ($taskEvent.Id -eq 2004 -or (($taskFields.Values -join ' ') -match 'codex|photocraft|vectorcraft|PSD Lingo')) {
            $taskEvents += @{id=$taskEvent.Id;provider=$taskEvent.ProviderName;at=$taskEvent.TimeCreated.ToUniversalTime().ToString('o');fields=$taskFields}
        }
    }
}
@{at=[DateTime]::UtcNow.ToString('o');os=$taskOS.Version;totalPhysicalKiB=$taskOS.TotalVisibleMemorySize;freePhysicalKiB=$taskOS.FreePhysicalMemory;totalVirtualKiB=$taskOS.TotalVirtualMemorySize;freeVirtualKiB=$taskOS.FreeVirtualMemory;commitBytes=$taskMemory.CommittedBytes;commitLimitBytes=$taskMemory.CommitLimit;processes=$taskProcesses;events=$taskEvents} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $taskOut 'windows.json') -Encoding utf8
$taskStart = [Diagnostics.ProcessStartInfo]::new()
$taskStart.FileName = $taskExe
$taskStart.WorkingDirectory = Join-Path $taskRoot 'app'
$taskStart.UseShellExecute = $false
$taskStart.CreateNoWindow = $true
$taskStart.Environment['ELECTRON_RUN_AS_NODE'] = '1'
$taskStart.ArgumentList.Add((Join-Path $PSScriptRoot 'probe.cjs'))
$taskStart.ArgumentList.Add($taskRoot)
$taskStart.ArgumentList.Add((Join-Path $taskOut 'connection.json'))
$taskChild = [Diagnostics.Process]::Start($taskStart)
if (-not $taskChild.WaitForExit(60000)) { $taskChild.Kill(); throw '取证进程超时；仅结束本次取证进程，原软件未动。' }
if (-not (Test-Path -LiteralPath (Join-Path $taskOut 'connection.json'))) { throw '未生成连接报告；请保留已生成的 Windows 事件报告。' }
Compress-Archive -LiteralPath (Join-Path $taskOut 'windows.json'),(Join-Path $taskOut 'connection.json') -DestinationPath ($taskOut + '.zip')
if (-not $NoDialog) { [System.Windows.Forms.MessageBox]::Show("取证完成。请将此文件发回：`n$taskOut.zip",'Sparkit 根因取证') | Out-Null }
Write-Output ($taskOut + '.zip')
