# Animation Studio 一键安装（Windows 10 / 11）。在「开始」菜单搜 PowerShell，打开后粘贴：
#
#   powershell -ExecutionPolicy Bypass -c "iwr -useb https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.ps1 -OutFile $env:TEMP\css-install.ps1; & $env:TEMP\css-install.ps1"
#
# 开始时问两件事（直接回车 = 默认）：装在哪个文件夹下（默认当前文件夹，在里面建 opc-animation-studio）、你的作品 workspace 放哪
# （默认安装文件夹里）。已经装过的，回车就是更新原来那份。不问：先设 $env:CSS_DIR（和 $env:CSS_WORKSPACE）。不需要管理员权限，不改系统：
# 电脑上已有合适版本的 Python（3.10+）、Node（20+）、git 就直接用；缺的或太旧的才自动装，只装在这个文件夹里。
# 再运行一次 = 更新到最新版，你的内容（workspace\）不动。装好后桌面上有快捷方式（中文系统叫「动画工作室」），双击就启动。
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar on
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'

$Repo   = if ($env:CSS_REPO)    { $env:CSS_REPO }    else { 'songshumei/opc-animation-studio' }
$Branch = if ($env:CSS_BRANCH)  { $env:CSS_BRANCH }  else { 'main' }
$GitUrl = if ($env:CSS_GIT_URL) { $env:CSS_GIT_URL } else { "https://github.com/$Repo.git" }
$Name   = 'opc-animation-studio'

# ---- where to install, where your work goes: asked once at the start (Enter = the default), then no more questions ----
function Is-Install($d) { $d -and (Test-Path (Join-Path $d 'studio\tools\install.ps1')) }
function Full-Path($p) {
  $p = $p.Trim().Trim('"').Trim("'")
  if ($p -eq '~' -or $p -like '~\*' -or $p -like '~/*') { $p = $HOME + $p.Substring(1) }
  if (-not [IO.Path]::IsPathRooted($p)) { $p = Join-Path (Get-Location).Path $p }
  [IO.Path]::GetFullPath($p).TrimEnd('\')
}
function Under($p) { $p = Full-Path $p; if ((Is-Install $p) -or (Split-Path $p -Leaf) -eq $Name) { $p } else { Join-Path $p $Name } }
$Here = (Get-Location).Path
# an admin PowerShell starts in C:\Windows\System32: nobody wants it there, offer the home folder instead
foreach ($sys in @($env:SystemRoot, $env:ProgramFiles, ${env:ProgramFiles(x86)})) { if ($sys -and $Here -like "$sys*") { $Here = $HOME } }
$Ask = (-not $env:CSS_DIR) -and (-not $env:CI) -and (-not $env:CSS_YES) -and [Environment]::UserInteractive
# an earlier install (here, or the old default places) is updated unless you name another place
$Found = @($Here, (Join-Path $Here $Name), (Join-Path $HOME $Name), (Join-Path $HOME 'animation-studio')) | Where-Object { Is-Install $_ } | Select-Object -First 1
if ($env:CSS_DIR) { $Dir = Full-Path $env:CSS_DIR }
elseif ($Found) {
  $Dir = $Found
  if ($Ask) {
    Write-Host "`n已经装在：$Found" -ForegroundColor Cyan
    $in = Read-Host "直接回车 = 更新这一份；要另外装一份，输入放在哪个文件夹下"
    if ($in.Trim()) { $Dir = Under $in }
  }
} else {
  $Dir = Join-Path $Here $Name
  if ($Ask) {
    Write-Host "`n① 装在哪个文件夹下？会在里面建 $Name" -ForegroundColor Cyan
    $in = Read-Host "   直接回车 = $Here"
    if ($in.Trim()) { $Dir = Under $in }
  }
}
$Ws = if ($env:CSS_WORKSPACE) { Full-Path $env:CSS_WORKSPACE } else { $null }
if ($Ask -and -not $Ws -and -not (Test-Path (Join-Path $Dir 'local.env'))) {
  Write-Host "`n② 你的作品（项目、素材，叫 workspace）放在哪里？" -ForegroundColor Cyan
  $in = Read-Host "   直接回车 = $Dir\workspace"
  if ($in.Trim()) { $Ws = Full-Path $in }
}
if ($Ask) { Write-Host "`n好的，装到 $Dir$(if ($Ws) { "，作品放在 $Ws" })。下面不用再操作，等它装完。" }
$Force  = $env:CSS_FORCE_TOOLS -eq '1'   # (tests) install Python / Node / git with pixi even if the machine has them

function Say($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Die($m) { Write-Host "`n✗ $m" -ForegroundColor Red; throw $m }   # throw, not exit: exit would close the PowerShell window

# does the command pass the test? (keep double quotes out of test arguments:
# Windows PowerShell 5.1 drops them when it passes arguments to a program)
function Probe($cmd, $test) {
  $exe = $cmd[0]
  if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { return $false }
  try { $rest = @($cmd | Select-Object -Skip 1) + $test; & $exe @rest 2>$null | Out-Null; return $LASTEXITCODE -eq 0 } catch { return $false }
}
$PyTest = @('-c', 'import sys, venv, ensurepip; sys.exit(0 if sys.version_info >= (3, 10) else 1)')
function Find-Python {
  if ($Force -and -not $script:ToolsDone) { return $null }
  $own = Join-Path $env:PIXI_HOME 'bin\python.exe'   # one this script installed earlier comes first
  foreach ($c in @(@($own), @('py', '-3'), @('python'), @('python3'))) { if (Probe $c $PyTest) { return ,$c } }   # (the Microsoft Store 'python' stub fails the test)
  return $null
}
# a Python that is there but not usable: say why (too old / a trimmed one without venv or ensurepip, like the embeddable zip)
$PyWhy = @('-c', 'import sys,importlib.util as u;print(''|''.join([''%d.%d.%d''%sys.version_info[:3],sys.executable]+[n for n in (''venv'',''ensurepip'') if not u.find_spec(n)]))')
function Why-Python {
  foreach ($c in @(@('py', '-3'), @('python'), @('python3'))) {
    if (-not (Get-Command $c[0] -ErrorAction SilentlyContinue)) { continue }
    try { $rest = @($c | Select-Object -Skip 1) + $PyWhy; $o = & $c[0] @rest 2>$null | Select-Object -First 1 } catch { $o = $null }
    if (-not $o -or $o -notmatch '^\d+\.\d+\.\d+\|') { continue }   # (the Microsoft Store stub prints nothing useful)
    $p = "$o".Trim().Split('|'); $v = $p[0]; $exe = $p[1]
    if ([version]$v -lt [version]'3.10') { Write-Host "    找到 $exe：版本 $v，低于 3.10，不能用" }
    elseif ($p.Count -gt 2) { Write-Host "    找到 $exe：$v，但缺少 $($p[2..($p.Count - 1)] -join '、')（像是精简版 Python），不能用" }
  }
}
function Node-Ok { if ($Force -and -not $script:ToolsDone) { return $false }; (Probe @('node') @('-e', 'process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)')) -and (Get-Command npm -ErrorAction SilentlyContinue) }
function Git-Ok  { if ($Force -and -not $script:ToolsDone) { return $false }; Probe @('git') @('--version') }

$Tools = Join-Path $Dir '.tools'
$env:PIXI_HOME = Join-Path $Tools 'pixi-home'
$env:PATH = (Join-Path $env:PIXI_HOME 'bin') + ';' + $env:PATH   # tools installed here earlier

# 1. check what this machine already has; only what is missing or too old gets installed (inside the project folder)
Say '1/4 检查这台电脑上已有的软件'
$need = @()
$py = Find-Python
# a Python on this computer (not one this script installed before) on a first install: use it, or install 3.12 into the
# install folder? Enter = use it. Without asking: $env:CSS_PYTHON = 'local' or 'install'.
$ownPy = Join-Path $env:PIXI_HOME 'bin\python.exe'
if ($py -and $py[0] -ne $ownPy -and -not (Test-Path (Join-Path $Dir '.venv'))) {
  $rest = @($py | Select-Object -Skip 1) + $PyWhy; $info = "$(& $py[0] @rest 2>$null | Select-Object -First 1)".Trim().Split('|')
  $choice = "$env:CSS_PYTHON".ToLower()
  if (-not $choice -and $Ask) {
    Write-Host "`n  电脑上有 Python $($info[0])（$($info[1])）" -ForegroundColor Cyan
    $in = Read-Host '  直接回车 = 用它；输入 2 = 另装一个 Python 3.12，只放在安装文件夹里，不影响电脑上原来的'
    $choice = if ($in.Trim() -eq '2') { 'install' } else { 'local' }
  }
  if ($choice -eq 'install') { $py = $null; $PyChosen = $true }
}
if ($py)           { Write-Host "  ✓ Python（用电脑上的：$($py -join ' ')）" }
elseif ($PyChosen) { Write-Host '  · Python：按你的选择，另装 3.12 到安装文件夹里'; $need += 'python=3.12' }
else               { Write-Host '  · Python：没有能用的（要 3.10 或更新）→ 自动安装 3.12，只装在安装文件夹里'; Why-Python; $need += 'python=3.12' }
if (Node-Ok)   { Write-Host "  ✓ Node $(node -v)（用你已经装的）" }      else { Write-Host '  · Node.js：没有或低于 20 → 自动安装 22'; $need += 'nodejs=22' }
if (Git-Ok)    { Write-Host '  ✓ git（用你已经装的）' }                  else { Write-Host '  · git：没有 → 自动安装'; $need += 'git' }

if ($need.Count) {
  # pixi: one exe, conda-forge packages, no admin rights; everything stays in $Dir\.tools
  $pixi = Join-Path $Tools 'pixi.exe'
  if (-not (Test-Path $pixi)) {
    New-Item -ItemType Directory -Force $Tools | Out-Null
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'aarch64' } else { 'x86_64' }
    $zip = Join-Path $env:TEMP 'pixi.zip'
    Invoke-WebRequest -UseBasicParsing "https://github.com/prefix-dev/pixi/releases/latest/download/pixi-$arch-pc-windows-msvc.zip" -OutFile $zip
    Expand-Archive -Force $zip $Tools
    Remove-Item $zip
  }
  # its download cache goes inside the install folder and is deleted afterwards (nothing left in your user folder)
  $env:PIXI_CACHE_DIR = Join-Path $Tools 'cache'; $env:RATTLER_CACHE_DIR = $env:PIXI_CACHE_DIR
  foreach ($pkg in $need) {
    Write-Host "  安装 $pkg …"
    & $pixi global install --quiet $pkg | Out-Null
    if ($LASTEXITCODE) { Die "安装 $pkg 失败" }
  }
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $env:PIXI_CACHE_DIR
  $script:ToolsDone = $true
  $py = Find-Python
  if (-not ($py -and (Node-Ok) -and (Git-Ok))) { Die '自动安装后检查还是不通过，请把上面的输出发给我们' }
}
# (not named Py: PowerShell names ignore case, and & 'py' would then call the function instead of the Python launcher)
function Run-Python { $rest = @($py | Select-Object -Skip 1) + $args; & $py[0] @rest; if ($LASTEXITCODE) { Die "运行失败：$($args -join ' ')" } }

# 2. the code: a git clone, so running this again updates it
if (Test-Path (Join-Path $Dir '.git')) {
  Say '2/4 更新代码'
  # in two steps, so that a network fault is not blamed on changed files
  git -C $Dir fetch origin
  if ($LASTEXITCODE) {
    $proxy = $env:HTTPS_PROXY; if (-not $proxy) { $proxy = git -C $Dir config --get-urlmatch http.proxy $GitUrl }
    if ($proxy) { Die "连不上 GitHub。git 设置了代理 ${proxy}：先打开代理软件，再运行一次更新" }
    Die '连不上 GitHub（网络？）。程序文件没有动过，网络好了再运行一次更新'
  }
  git -C $Dir merge --ff-only '@{u}'
  if ($LASTEXITCODE) { Die "更新失败：$Dir 里的程序文件被改动过？" }
} else {
  if ((Test-Path $Dir) -and (Get-ChildItem -Force $Dir | Where-Object { $_.Name -ne '.tools' })) { Die "$Dir 已经存在而且不是空的。再运行一次安装，换一个文件夹" }
  Say "2/4 下载 Animation Studio → $Dir"
  # init + fetch instead of clone: the folder may already hold .tools (the Python / Node / git installed above)
  New-Item -ItemType Directory -Force $Dir | Out-Null
  git -C $Dir init -q -b $Branch
  git -C $Dir config core.longpaths true
  git -C $Dir remote add origin $GitUrl
  git -C $Dir fetch -q --depth 1 origin $Branch
  if ($LASTEXITCODE) { Die '下载失败（网络？）' }
  git -C $Dir checkout -q -f -B $Branch FETCH_HEAD
  git -C $Dir branch -q --set-upstream-to "origin/$Branch"
  if ($LASTEXITCODE) { Die '下载失败' }
}
git -C $Dir config core.longpaths true
Set-Location $Dir
# a workspace somewhere else: written to local.env before setup reads it (an existing local.env is never changed)
if ($Ws -and $Ws -ne (Join-Path $Dir 'workspace') -and -not (Test-Path 'local.env')) {
  $t = [IO.File]::ReadAllText((Join-Path $Dir 'local.env.example'))
  [IO.File]::WriteAllText((Join-Path $Dir 'local.env'), $t.TrimEnd() + "`r`n`r`n# 安装时选的作品位置`r`nSTUDIO_WORKSPACE=$Ws`r`n", (New-Object Text.UTF8Encoding $false))
}

# 3. packages, config, workspace with the demo, web page
Say '3/4 安装程序包、建工作区（第一次要下载几百 MB，请稍等）'
Run-Python studio\tools\studio.py setup
if (-not $env:CSS_NO_SOUND -and -not (Test-Path 'workspace\library\sound\audio')) {
  $rest = @($py | Select-Object -Skip 1) + @('studio\tools\studio.py', 'fetch-sound'); & $py[0] @rest
  if ($LASTEXITCODE) { Write-Host '（音效库没下载完，可以稍后再运行一次安装）' }
}

# 4. desktop shortcut, start, open the browser
Say '4/4 启动'
if (-not $env:CI) {
  $name = if ((Get-UICulture).Name -like 'zh*') { '动画工作室' } else { 'Animation Studio' }
  $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
  $s.TargetPath = Join-Path $Dir 'studio\tools\start-studio.bat'; $s.WorkingDirectory = $Dir; $s.WindowStyle = 7; $s.Save()
}
Run-Python studio\tools\studio.py start
if (-not $env:CI) { Run-Python studio\tools\studio.py open }
Write-Host ''
Write-Host "✓ 装好了，已经启动。" -ForegroundColor Green
Write-Host "  以后启动：双击桌面上的快捷方式（或 $Dir\studio\tools\start-studio.bat）"
Write-Host "  停止：    $Dir\studio\tools\stop-studio.bat"
Write-Host "  更新：    $Dir\studio\tools\update-studio.bat（或再运行一次安装命令）"
