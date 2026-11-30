Option Explicit
Dim sh, fso, root, ps, script, command, argument, exitCode, launchError, launchDescription, logFile
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
ps = sh.ExpandEnvironmentStrings("%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe")
script = root & "\Collect-SparkitTask.ps1"
If Not fso.FileExists(script) Then
  MsgBox "Please extract the entire ZIP first. Missing: " & script, 16, "Sparkit task evidence"
  WScript.Quit 3
End If
If Not fso.FileExists(ps) Then
  Set logFile = fso.CreateTextFile(root & "\collector-error.txt", True, True)
  logFile.WriteLine "Codex bundled PowerShell 7 is unavailable: " & ps
  logFile.Close
  MsgBox "Codex bundled PowerShell 7 was not found. Send collector-error.txt back. No other PowerShell was selected.", 16, "Sparkit task evidence"
  WScript.Quit 2
End If
Set logFile = fso.CreateTextFile(root & "\powershell-location.txt", True, True)
logFile.WriteLine ps
logFile.Close
command = Chr(34) & ps & Chr(34) & " -NoProfile -STA -ExecutionPolicy Bypass -File " & Chr(34) & script & Chr(34)
For Each argument In WScript.Arguments
  If InStr(argument, Chr(34)) > 0 Then WScript.Quit 4
  command = command & " " & Chr(34) & argument & Chr(34)
Next
On Error Resume Next
exitCode = sh.Run(command, 0, True)
launchError = Err.Number
launchDescription = Err.Description
On Error GoTo 0
If launchError <> 0 Then
  Set logFile = fso.CreateTextFile(root & "\collector-error.txt", True, True)
  logFile.WriteLine "Codex bundled PowerShell launch failed: " & ps
  logFile.WriteLine CStr(launchError) & ": " & launchDescription
  logFile.Close
  MsgBox "Codex bundled PowerShell could not start. Send collector-error.txt back.", 16, "Sparkit task evidence"
  WScript.Quit 5
End If
If exitCode <> 0 Then MsgBox "Collection failed. See collector-error.txt beside this launcher.", 16, "Sparkit task evidence"
WScript.Quit exitCode