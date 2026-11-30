Option Explicit
Dim sh, fso, ps, root, command, item, argument, exitCode, candidates, logFile, launchError, launchDescription
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
candidates = Array("C:\Program Files\PowerShell\7\pwsh.exe", sh.ExpandEnvironmentStrings("%ProgramFiles%\PowerShell\7\pwsh.exe"), sh.ExpandEnvironmentStrings("%LOCALAPPDATA%\Microsoft\PowerShell\7\pwsh.exe"), sh.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\PowerShell\7\pwsh.exe"), sh.ExpandEnvironmentStrings("%LOCALAPPDATA%\Microsoft\WindowsApps\pwsh.exe"))
ps = FindInPaths(candidates)
If ps = "" Then ps = FindInRegistry()
If ps = "" Then
  For Each item In Split(sh.ExpandEnvironmentStrings("%PATH%"), ";")
    If Len(item) > 0 Then
      ps = FindInPaths(Array(Replace(item, Chr(34), "") & "\pwsh.exe"))
      If ps <> "" Then Exit For
    End If
  Next
End If
If ps = "" Then
  ps = InputBox("Automatic discovery did not locate PowerShell 7. Paste the full path of your existing pwsh.exe. No reinstall is required.", "Select installed PowerShell 7")
  If ps = "" Then WScript.Quit 2
  ps = Trim(Replace(ps, Chr(34), ""))
  ' Execution aliases may not expose normal file metadata. Let Windows launch
  ' an explicitly selected absolute pwsh.exe; the PS1 checks the runtime version.
  If LCase(fso.GetFileName(ps)) <> "pwsh.exe" Or Not IsAbsolutePath(ps) Then ps = ""
End If
If ps = "" Then
  MsgBox "Please enter the full absolute path of your existing pwsh.exe.", 16, "Sparkit task evidence"
  WScript.Quit 2
End If
Set logFile = fso.CreateTextFile(root & "\powershell-location.txt", True, True)
logFile.WriteLine ps
logFile.Close
item = root & "\Collect-SparkitTask.ps1"
If Not fso.FileExists(item) Then
  MsgBox "Please extract the whole ZIP first. Missing: " & item, 16, "Sparkit task evidence"
  WScript.Quit 3
End If
command = Chr(34) & ps & Chr(34) & " -NoProfile -STA -ExecutionPolicy Bypass -File " & Chr(34) & item & Chr(34)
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
  logFile.WriteLine "PowerShell launch failed: " & ps
  logFile.WriteLine CStr(launchError) & ": " & launchDescription
  logFile.Close
  MsgBox "Windows could not launch the selected pwsh.exe. See collector-error.txt beside this launcher.", 16, "Sparkit task evidence"
  WScript.Quit 5
End If
If exitCode <> 0 Then MsgBox "Collection failed. See collector-error.txt beside this launcher.", 16, "Sparkit task evidence"
WScript.Quit exitCode

Function FindInPaths(paths)
  Dim candidate
  FindInPaths = ""
  On Error Resume Next
  For Each candidate In paths
    Err.Clear
    If fso.FileExists(candidate) Then
      FindInPaths = candidate
      Exit Function
    End If
  Next
  On Error GoTo 0
End Function

Function IsAbsolutePath(value)
  IsAbsolutePath = False
  If Len(value) >= 3 Then
    IsAbsolutePath = (Mid(value, 2, 2) = ":\" Or Left(value, 2) = "\\")
  End If
End Function

Function FindInRegistry()
  Dim registry, hive, key, subkeys, subkey, location, found
  FindInRegistry = ""
  On Error Resume Next
  Set registry = GetObject("winmgmts:{impersonationLevel=impersonate}!\\.\root\default:StdRegProv")
  For Each hive In Array(&H80000002, &H80000001)
    key = "SOFTWARE\Microsoft\PowerShellCore\InstalledVersions"
    subkeys = Null
    registry.EnumKey hive, key, subkeys
    If IsArray(subkeys) Then
      For Each subkey In subkeys
        location = ""
        registry.GetStringValue hive, key & "\" & subkey, "InstallLocation", location
        If VarType(location) = 8 And Len(location) > 0 Then
          found = FindInPaths(Array(location & "\pwsh.exe"))
          If found <> "" Then
            FindInRegistry = found
            Exit Function
          End If
        End If
      Next
    End If
  Next
  On Error GoTo 0
End Function
