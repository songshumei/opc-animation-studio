# Animation Studio · 动画工作室

[English](README.md)

AI 辅助、把一个题材做成**一集一集的动画短片**的网页工作台：**你定方向、把关，AI 写剧本和分镜，电脑自动配音、出动画、导出成片。**

![工作台](docs/img/zh-CN/shots.png)

## 能做什么

- **从资料到成片，一条龙**：知识地图 → 系列主线 → 分段、分场 → 旁白 → 分镜 → 逐镜确认 → 导出。每一步 AI 先写，你看过点「确认」才往下走。
- **直接出成片，不用另找视频平台**：配音、动画、字幕、配乐、音效都在你自己的电脑上做，不花钱。
- **随改随看**：改一句话，这句自动重新配音，几秒后预览里就能听到看到。
- **发 YouTube 也方便**：一键导出不烧字幕的版本，加上中文、英文 `.srt` 字幕文件。
- **导出后自动质检**：查画面停太久、闪白、构图重复、缺字、音量、时长，列出来请你看一眼。
- **十种画风**：默认 Q 版火柴人；另有极简线稿、复古电视、像素剧场、白板图解等 B1–B9 九种（见 `styles/`）。火柴人、白板、像素、老电视是电脑直接画的，不用出图。
- **角色长得一致**：角色、场景、道具存成资产卡，每个镜头都引用同一张卡。角色工坊点选就能出外观和三视图提示词。
- **花钱有数**：会花钱的只有生图和 AI 润色，每次都先弹窗确认。

## 安装（只需要一次）

**Windows 10 / 11**：在「开始」菜单搜「PowerShell」打开，粘贴下面这一句回车：

```powershell
powershell -ExecutionPolicy Bypass -c "iwr -useb https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.ps1 -OutFile $env:TEMP\css-install.ps1; & $env:TEMP\css-install.ps1"
```

开始时会问两件事，直接回车就用默认：**装在哪个文件夹下**（默认是当前文件夹，在里面建 `opc-animation-studio`），**你的作品（workspace）放在哪里**（默认在安装文件夹里）。之后不用再操作。

装好后桌面上会多一个 **「动画工作室」**，以后双击它就启动。安装文件夹里还有 `studio\tools\stop-studio.bat`（停止）和 `studio\tools\update-studio.bat`（更新）。

**macOS、Linux**：打开「终端」，粘贴这一句回车：

```bash
curl -fsSL https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.sh | bash
```

同样会先问装在哪、作品放哪。以后启动运行安装文件夹里的 `studio/tools/start.sh`，停止运行 `studio/tools/stop.sh`。

已经装过的，再运行安装命令时会认出原来那份（包括 2026 年 12 月以前默认装在用户目录下 `animation-studio` 的），直接回车就是更新它，不用搬。

两种安装都会自己装好一切，装完在浏览器里打开。不需要管理员密码，也不改系统：电脑上已有合适版本的 Python（3.10+）、Node（20+）、git 就直接用，缺的才自动装进安装文件夹。第一次要下载几百 MB。

- 更新：再运行一次安装命令（Windows 也可以双击 `studio\tools\update-studio.bat`）。你的内容在 `workspace/`，不会被动到。
- 以前装过、想要示例项目：把安装文件夹里的 `demo/demo-zhou` 复制到 `workspace/projects/` 下面。
- 想让局域网里别的电脑也能打开：把 `local.env` 里的 `STUDIO_HOST` 改成本机的局域网地址，这时需要登录（`studio/tools/set-password.sh` 建账号；Windows 在安装文件夹里运行 `.venv\Scripts\python studio\tools\studio.py set-password 名字`）。
- 想让外网也能打开：在 `local.env` 里写 `STUDIO_PUBLIC_PORT` 和 `STUDIO_PUBLIC_HOST`（见 `local.env.example`），并在防火墙放行这个端口。走 https，必须登录，登录后 400 天内来过就不用再登录。没有正式证书时，浏览器第一次会提醒。
- 生图、AI 润色的 key 写在安装文件夹里的 `.env`，不填也能用其余全部功能。
- Windows 第一次启动时，防火墙可能问要不要让 Python 联网：只在本机用就点「取消」，局域网要用就点「允许」。

## 五分钟上手

1. **看示例**：网页左边「项目」里点开 **「示例：周朝八百年」**。这是一段 45 秒的开场，旁白、配音、分镜都写好了。点右边预览的 ▶ 播放，再点工具栏的「一键展开到某一层」→「镜头」，看每句话配了什么画面。
2. **让 AI 上线**：网页里的「AI 对话」由你电脑上的 AI 编程助手回复。用它打开安装文件夹 `opc-animation-studio`，对它说 **「上线网页对话」**。网页 AI 对话顶上显示「AI 在线」就好了。
3. **做自己的**：「项目」→「＋ 新建项目」，然后在 AI 对话里说「给这个项目做知识地图」。不知道下一步做什么，点工作台「系列」那一行右边的「制作流程」，看「下一步」。

完整步骤、每个按钮在哪、常见问题，见网页左下角 **❓ 帮助**，或直接看[使用手册](docs/zh-CN/user-guide.md)（[English](docs/en/user-guide.md)）。

## 目录

```
docs/        使用手册（en/ 英文、zh-CN/ 中文；网页里的「帮助」就是它）和截图（img/en/、img/zh-CN/）
demo/        示例项目（第一次安装时复制进工作区）
studio/      平台：server（FastAPI）、web（React）、pipeline（配音、渲染、质检）、render（Remotion）、tools（安装、启动、停止、更新：install.sh / install.ps1、start.sh、*-studio.bat 等）
skills/      AI 助手技能，每个都有 SKILL.md（英文）+ SKILL.zh-CN.md，资料分 references/en/、references/zh-CN/：
             topic-hook（选题、开头钩子）、script-writing（口播稿、事实表、去 AI 味检查）、
             shot-description（一句镜头描述 → 节拍、动作、逐拍看图自查）、
             animation-studio（分镜、镜头提示词、示意动画、声音）。这里的写作指南平台剧本引擎也读
styles/      画风包：一个画风一个文件夹（画风锚点、引擎参数；en/、zh-CN/ 下是制作规范和验收标准）
library/     公共数据（新工作区从这里复制一份）：词库、地名、字体、音效目录、特效
workspace/   你自己的内容（安装时创建，独立 git 仓库，不在本仓库里）
```

## 许可

MIT，见 `LICENSE`。第三方部分（音效、字体、Remotion、地图数据、画风来源）见 `NOTICE.md`。
注意：渲染用的 Remotion 有自己的许可，个人和 3 人以内的团队免费，更大的公司需要购买。
