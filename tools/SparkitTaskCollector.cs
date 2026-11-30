// Build as .NET Framework AnyCPU winexe. No VBS, CMD or PowerShell file association.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class SparkitTaskCollector {
 static readonly object gate=new object();
 static string logRoot,logPath;
 static Form form;
 static Label status;
 static TextBox output;
 static Button open;
 static bool running=true;
 static string selected;
 static string Q(string value) {
  if(value.IndexOf('"')>=0||value.IndexOf('\0')>=0)throw new ArgumentException("路径包含无效字符");
  return "\""+value.TrimEnd('\\')+"\"";
 }
 static void Log(string text) {
  lock(gate)File.AppendAllText(logPath,DateTime.Now.ToString("HH:mm:ss ")+text+Environment.NewLine,Encoding.UTF8);
  if(form!=null&&form.IsHandleCreated&&!form.IsDisposed)form.BeginInvoke((Action)(()=>{output.AppendText(text+Environment.NewLine);}));
 }
 static void Stage(string text) {if(form!=null&&!form.IsDisposed)form.BeginInvoke((Action)(()=>status.Text=text));}
 static IEnumerable<string> Candidates() {
  var found=new List<string>();
  Action<string> add=p=>{if(!String.IsNullOrWhiteSpace(p))found.Add(Environment.ExpandEnvironmentVariables(p));};
  add("%USERPROFILE%\\.cache\\codex-runtimes\\codex-primary-runtime\\dependencies\\native\\powershell\\pwsh.exe");
  add("%ProgramW6432%\\PowerShell\\7\\pwsh.exe");
  add("%ProgramFiles%\\PowerShell\\7\\pwsh.exe");
  add("%ProgramFiles(x86)%\\PowerShell\\7\\pwsh.exe");
  add("%LOCALAPPDATA%\\Microsoft\\PowerShell\\7\\pwsh.exe");
  add("%LOCALAPPDATA%\\Programs\\PowerShell\\7\\pwsh.exe");
  foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})foreach(var hive in new[]{RegistryHive.LocalMachine,RegistryHive.CurrentUser}) {
   try {using(var registry=RegistryKey.OpenBaseKey(hive,view))using(var root=registry.OpenSubKey("SOFTWARE\\Microsoft\\PowerShellCore\\InstalledVersions")) {
    if(root!=null)foreach(var name in root.GetSubKeyNames())using(var key=root.OpenSubKey(name)) {
     var location=key==null?null:key.GetValue("InstallLocation") as string;
     if(!String.IsNullOrWhiteSpace(location))add(Path.Combine(location,"pwsh.exe"));
    }
   }}catch(Exception e){Log("注册信息读取未完成："+e.Message);}
  }
  add("%LOCALAPPDATA%\\Microsoft\\WindowsApps\\pwsh.exe");
  foreach(var dir in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')) {
   try {if(!String.IsNullOrWhiteSpace(dir))add(Path.Combine(dir.Trim().Trim('"'),"pwsh.exe"));}catch{}
  }
  return found;
 }
 static bool Probe(string executable) {
  var start=new ProcessStartInfo(executable,"-NoLogo -NoProfile -NonInteractive -Command \"if ($PSVersionTable.PSVersion.Major -ge 7 -and ('System.Text.Json.Nodes.JsonNode' -as [type])) { [Console]::WriteLine('SPARKIT_PS7_READY'); exit 0 } else { [Console]::Error.WriteLine('Collector needs PowerShell 7 with System.Text.Json.Nodes (7.2 or newer)'); exit 7 }\"");
  start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;
  var stdout=new StringBuilder();var stderr=new StringBuilder();
  try {using(var process=new Process()){process.StartInfo=start;
   process.OutputDataReceived+=(s,e)=>{if(e.Data!=null)lock(stdout)if(stdout.Length<8192)stdout.AppendLine(e.Data);};
   process.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)lock(stderr)if(stderr.Length<8192)stderr.AppendLine(e.Data);};
   if(!process.Start())throw new IOException("没有启动进程");process.BeginOutputReadLine();process.BeginErrorReadLine();
   if(!process.WaitForExit(12000)){try{process.Kill();process.WaitForExit(2000);}catch{}Log("启动探针超时（未开始采集）："+executable);return false;}
   process.WaitForExit();
   var ok=process.ExitCode==0&&stdout.ToString().Contains("SPARKIT_PS7_READY");
   Log((ok?"启动验证通过：":"入口不可用：")+executable+"；退出码 "+process.ExitCode);
   if(!ok)Log("启动输出："+stdout.ToString()+stderr.ToString());
   return ok;
  }}catch(Exception e){Log("无法启动："+executable+"；"+e.Message);return false;}
 }
 static string FindPowerShell() {
  var tried=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  foreach(var candidate in Candidates()) {
   string full;try{full=Path.GetFullPath(candidate);}catch{continue;}
   if(!tried.Add(full))continue;
   // Store aliases do not have dependable file/version metadata; Windows starts them.
   if(!File.Exists(full)&&full.IndexOf("\\WindowsApps\\",StringComparison.OrdinalIgnoreCase)<0){Log("入口不存在："+full);continue;}
   Stage("正在验证 PowerShell 7 启动入口…");if(Probe(full))return full;
  }
  return null;
 }
 static int Collect(string ps,string script,string task,string profile,bool quiet) {
  var args="-NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File "+Q(script)+" -TaskId "+Q(task)+" -OutputRoot "+Q(logRoot)+" -LogRoot "+Q(logRoot);
  if(!String.IsNullOrEmpty(profile))args+=" -ProfileRoot "+Q(profile);
  if(quiet)args+=" -NoDialog";
  var start=new ProcessStartInfo(ps,args);start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;
  using(var process=new Process()){process.StartInfo=start;
   process.OutputDataReceived+=(s,e)=>{if(e.Data!=null)Log(e.Data);};
   process.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)Log("脚本错误："+e.Data);};
   if(!process.Start())throw new IOException("采集进程没有启动");
   process.BeginOutputReadLine();process.BeginErrorReadLine();process.WaitForExit();return process.ExitCode;
  }
 }
 static int Run(string[] args,bool quiet) {
  var script=Path.Combine(logRoot,"Collect-SparkitTask.ps1");
  string task="7c29ce0f-5b3d-4cfe-98dc-4289c4528834",profile=null;
  for(int i=0;i<args.Length;i++)if(args[i]=="--task"&&i+1<args.Length)task=args[++i];else if(args[i]=="--profile"&&i+1<args.Length)profile=args[++i];
  try {
   using(var embedded=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("collector.ps1")) {
    if(embedded==null)throw new IOException("此采集程序缺少内嵌脚本，请使用完整的新取证包。");
    using(var target=File.Create(script))embedded.CopyTo(target);
   }
   Guid id;if(!Guid.TryParse(task,out id))throw new ArgumentException("任务编号无效");
   selected=FindPowerShell();
   if(selected==null)throw new IOException("已检查 Codex、已安装目录、注册信息和执行别名，但没有能实际启动的 PowerShell 7。具体原因已保留在本窗口和 launcher.log。");
   Stage("正在采集任务记录；不会启动设计软件或重跑任务…");
   var code=Collect(selected,script,task,profile,quiet);
   if(code!=0)throw new IOException("采集脚本退出码 "+code+"。请将本目录中的 launcher.log 和 collector-error.txt 发回。");
   if(!File.Exists(Path.Combine(logRoot,"collector-result.json")))throw new IOException("采集未返回结果清单，不能标记完成。");
   Stage("采集完成。点击“打开结果文件夹”，将其中的任务取证 ZIP 发回。");Log("完成；结果目录："+logRoot);return 0;
  }catch(Exception e){Log("未完成："+e.Message);File.WriteAllText(Path.Combine(logRoot,"launcher-error.txt"),e.ToString(),Encoding.UTF8);Stage("采集未完成。点击“打开结果文件夹”，把日志文件发回。");return 1;}
 }
 [STAThread] static int Main(string[] args) {
  var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
  if(String.IsNullOrWhiteSpace(local)||!Path.IsPathRooted(local))local=Path.GetTempPath();
  logRoot=Path.Combine(local,"SparkitEvidence",DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+"-"+Process.GetCurrentProcess().Id);
  try{Directory.CreateDirectory(logRoot);}catch {
   try{logRoot=Path.Combine(Path.GetTempPath(),"SparkitEvidence",Guid.NewGuid().ToString());Directory.CreateDirectory(logRoot);}
   catch(Exception e){MessageBox.Show("无法建立采集输出目录："+e.Message,"灵搭任务取证");return 1;}
  }
  logPath=Path.Combine(logRoot,"launcher.log");
  bool quiet=Array.IndexOf(args,"--self-test")>=0;
  if(quiet){var code=Run(args,true);File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"launcher-test-result.txt"),logRoot,Encoding.UTF8);return code;}
  Application.EnableVisualStyles();form=new Form{Text="灵搭 Sparkit · 任务取证",Width=760,Height=480,StartPosition=FormStartPosition.CenterScreen};
  status=new Label{Dock=DockStyle.Top,Height=65,Padding=new Padding(16),Text="正在准备采集…"};
  output=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Both,WordWrap=false};
  open=new Button{Text="打开结果文件夹",Dock=DockStyle.Bottom,Height=44};
  open.Click+=(s,e)=>{try{Process.Start(new ProcessStartInfo(logRoot){UseShellExecute=true});}catch(Exception ex){MessageBox.Show(ex.Message);}};
  form.Controls.Add(output);form.Controls.Add(status);form.Controls.Add(open);
  form.FormClosing+=(s,e)=>{if(running){e.Cancel=true;MessageBox.Show("采集仍在运行。此窗口保留进度，请等待完成；没有操作原任务。","灵搭任务取证");}};
  form.Shown+=(s,e)=>ThreadPool.QueueUserWorkItem(_=>{int code=Run(args,false);running=false;form.BeginInvoke((Action)(()=>form.Text=code==0?"灵搭 · 采集完成":"灵搭 · 采集未完成（已保留原因）"));});
  Application.Run(form);return 0;
 }
}
