# Animation Studio 一键安装（Windows 10 / 11）。在「开始」菜单搜 PowerShell，打开后粘贴：
#
#   powershell -ExecutionPolicy Bypass -c "iwr -useb https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.ps1 -OutFile $env:TEMP\css-install.ps1; & $env:TEMP\css-install.ps1"
#
# 装到 %USERPROFILE%\animation-studio（想换地方：先 $env:CSS_DIR='D:\别的\路径'）。不需要管理员权限，不改系统：
# 电脑上已有合适版本的 Python（3.11+）、Node（20+）、git 就直接用；缺的或太旧的才自动装，只装在这个文件夹里。
# 再运行一次 = 更新到最新版，你的内容（workspace\）不动。装好后桌面上有快捷方式（中文系统叫「动画工作室」），双击就启动。
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar on
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'

$Repo   = if ($env:CSS_REPO)    { $env:CSS_REPO }    else { 'songshumei/opc-animation-studio' }
$Branch = if ($env:CSS_BRANCH)  { $env:CSS_BRANCH }  else { 'main' }
$GitUrl = if ($env:CSS_GIT_URL) { $env:CSS_GIT_URL } else { "https://github.com/$Repo.git" }
$Dir    = if ($env:CSS_DIR)     { $env:CSS_DIR.TrimEnd('\') } else { Join-Path $HOME 'animation-studio' }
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
$PyTest = @('-c', 'import sys, venv, ensurepip; sys.exit(0 if sys.version_info >= (3, 11) else 1)')
function Find-Python {
  if ($Force -and -not $script:ToolsDone) { return $null }
  $own = Join-Path $env:PIXI_HOME 'bin\python.exe'   # one this script installed earlier comes first
  foreach ($c in @(@($own), @('py', '-3'), @('python'), @('python3'))) { if (Probe $c $PyTest) { return ,$c } }   # (the Microsoft Store 'python' stub fails the test)
  return $null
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
if ($py)       { Write-Host "  ✓ Python（用你已经装的：$($py -join ' ')）" } else { Write-Host '  · Python：没有或低于 3.11 → 自动安装 3.12'; $need += 'python=3.12' }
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
  foreach ($pkg in $need) {
    Write-Host "  安装 $pkg …"
    & $pixi global install --quiet $pkg | Out-Null
    if ($LASTEXITCODE) { Die "安装 $pkg 失败" }
  }
  $script:ToolsDone = $true
  $py = Find-Python
  if (-not ($py -and (Node-Ok) -and (Git-Ok))) { Die '自动安装后检查还是不通过，请把上面的输出发给我们' }
}
# (not named Py: PowerShell names ignore case, and & 'py' would then call the function instead of the Python launcher)
function Run-Python { $rest = @($py | Select-Object -Skip 1) + $args; & $py[0] @rest; if ($LASTEXITCODE) { Die "运行失败：$($args -join ' ')" } }

# 2. the code: a git clone, so running this again updates it
if (Test-Path (Join-Path $Dir '.git')) {
  Say '2/4 更新代码'
  git -C $Dir pull --ff-only
  if ($LASTEXITCODE) { Die "更新失败：$Dir 里的程序文件被改动过？" }
} else {
  if ((Test-Path $Dir) -and (Get-ChildItem -Force $Dir | Where-Object { $_.Name -ne '.tools' })) { Die "$Dir 已经存在而且不是空的。换个地方：先运行 `$env:CSS_DIR='D:\别的\路径'" }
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
