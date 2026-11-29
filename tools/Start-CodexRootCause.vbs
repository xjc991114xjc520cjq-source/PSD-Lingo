Option Explicit
Dim sh, fso, ps, root, command, item, argument, exitCode
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
ps = "C:\Program Files\PowerShell\7\pwsh.exe"
If Not fso.FileExists(ps) Then
  MsgBox "PowerShell 7 was not found at: " & ps & vbCrLf & "Install PowerShell 7 before running this tool.", 16, "Sparkit diagnostics"
  WScript.Quit 2
End If
item = root & "\Collect-CodexRootCause.ps1"
If Not fso.FileExists(item) Then
  MsgBox "Please extract the whole ZIP first. Missing: " & item, 16, "Sparkit diagnostics"
  WScript.Quit 3
End If
command = Chr(34) & ps & Chr(34) & " -NoProfile -STA -ExecutionPolicy Bypass -File " & Chr(34) & item & Chr(34)
For Each argument In WScript.Arguments
  If InStr(argument, Chr(34)) > 0 Then WScript.Quit 4
  command = command & " " & Chr(34) & argument & Chr(34)
Next
exitCode = sh.Run(command, 0, True)
If exitCode <> 0 Then MsgBox "Collection failed. See collector-error.txt beside this launcher.", 16, "Sparkit diagnostics"
WScript.Quit exitCode
