# Animation Studio

[中文说明](README.zh-CN.md)

An AI-assisted web studio for making **animated series, one episode at a time**: **you set the direction and approve each step, an AI writes the script and the storyboard, and your own computer voices, animates and exports the finished film.**

![The workbench](docs/img/en/shots.png)

> The interface is in English and Chinese (switch with the 🌐 button in the status bar). The AI writes in the project's main language, Chinese by default; English episodes are planned.

## What it does

- **From research to finished film**: knowledge map → series storyline → segments and scenes → narration → storyboard → shot-by-shot approval → export. The AI drafts each step; nothing moves on until you click "approve".
- **Finished films, no video platform needed**: voice, animation, subtitles, music and sound effects are all made on your own computer, for free.
- **See changes right away**: edit a line and it is re-voiced automatically; seconds later you hear and see it in the preview.
- **Ready for YouTube**: export a version without burnt-in subtitles, plus Chinese and English `.srt` files, in one click.
- **Automatic QC after export**: stalled pictures, white flashes, repeated compositions, missing glyphs, loudness and length are listed for you to check.
- **Ten art styles**: Q-style stick figures by default, plus nine B1–B9 styles such as minimal line, retro TV, pixel theater and whiteboard (see `styles/`). Stick figures, whiteboard, pixel and retro TV are drawn by the computer, with no image generation.
- **Characters stay consistent**: characters, scenes and props are asset cards that every shot refers to. The character workshop builds looks and turnaround prompts by clicking.
- **No surprise costs**: only image generation and AI polishing cost money, and a dialog asks every time.

## Install (once)

**Windows 10 / 11**: search the Start menu for "PowerShell", open it, paste this line and press Enter:

```powershell
powershell -ExecutionPolicy Bypass -c "iwr -useb https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.ps1 -OutFile $env:TEMP\css-install.ps1; & $env:TEMP\css-install.ps1"
```

It first asks two things; press Enter for the defaults: **which folder to install under** (default: the current folder, where it creates `opc-animation-studio`) and **where your work (the workspace) goes** (default: inside the install folder). After that nothing more to do.

Afterwards there is a **Animation Studio** shortcut on the desktop; double-click it to start. The install folder also has `studio\tools\stop-studio.bat` and `studio\tools\update-studio.bat`.

**macOS, Linux**: open a terminal, paste this line and press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.sh | bash
```

It asks the same two questions. From then on start it with `studio/tools/start.sh` in the install folder and stop it with `studio/tools/stop.sh`.

Running the install command again finds an existing install (including one from before December 2026 in `animation-studio` in your home folder); press Enter to update it, nothing needs to move.

Both installers set up everything themselves and open the browser when done. No admin password, no changes to the system: Python (3.10+), Node (20+) and git already on the computer are used as they are; only missing ones are installed, inside the install folder. The first install downloads a few hundred MB.

- Update: run the install command again (on Windows you can also double-click `studio\tools\update-studio.bat`). Your content in `workspace/` is never touched.
- Installed earlier and want the example project: copy `demo/demo-zhou` from the install folder into `workspace/projects/`.
- To open it from other computers on your network: set `STUDIO_HOST` in `local.env` to this computer's LAN address; login is then required (create accounts with `studio/tools/set-password.sh`; on Windows run `.venv\Scripts\python studio\tools\studio.py set-password <name>` in the install folder).
- To open it from the internet: set `STUDIO_PUBLIC_PORT` and `STUDIO_PUBLIC_HOST` in `local.env` (see `local.env.example`) and open that port in the firewall. It is https, login is always required, and a browser stays logged in for 400 days after its last visit. Without a certificate of your own the browser warns once.
- Keys for image generation and AI polishing go in `.env` in the install folder; everything else works without them.
- On first start Windows Firewall may ask whether Python may use the network: click "Cancel" if you only use it on this computer, "Allow" for your LAN.

## Five-minute start

1. **Look at the example**: in the web page, open **「示例：周朝八百年」 (Example: 800 years of Zhou)** under Projects on the left. It is a 45-second opening with narration, voice and storyboard already written. Press ▶ in the preview on the right, then use the toolbar's "expand to a level" → "shots" to see the picture for every line.
2. **Bring the AI online**: the web page's AI chat is answered by an AI coding assistant on your computer. Open the install folder `opc-animation-studio` with it and say **「上线网页对话」** ("go online for the web chat"). When the chat shows "AI online" you're set.
3. **Make your own**: Projects → "+ New project", then tell the AI chat "make a knowledge map for this project". Whenever you're unsure what's next, click "Production flow" on the series row of the workbench and look at "Next step".

The full steps, where every button is and an FAQ: the **❓ Help** button at the bottom left of the web page, or the [user guide](docs/en/user-guide.md) ([中文](docs/zh-CN/user-guide.md)).

## Folders

```
docs/        user guide (en/, zh-CN/; the web page's Help shows it) and its screenshots (img/en/, img/zh-CN/)
demo/        example project (copied into the workspace on first install)
studio/      the platform: server (FastAPI), web (React), pipeline (voice, render, QC), render (Remotion), tools (install, start, stop, update: install.sh / install.ps1, start.sh, *-studio.bat …)
skills/      AI assistant skills, each with SKILL.md (English) + SKILL.zh-CN.md and references/en/, references/zh-CN/:
             topic-hook (topics, opening hooks), script-writing (voice-over scripts, fact table, anti-AI checker),
             shot-description (one sentence per shot → beats, motions, checked stills),
             animation-studio (storyboard, shot prompts, previews, sound). The writing guides here also feed the script engine
styles/      style packs, one folder per style (anchor, engine parameters, en/ and zh-CN/ production spec and acceptance criteria)
library/     shared data (each new workspace starts from a copy): vocabularies, place names, fonts, sound catalog, effects
workspace/   your own content (created at install, its own git repository, not part of this one)
```

## License

MIT, see `LICENSE`. Third-party parts (sound effects, fonts, Remotion, map data, style sources) are listed in `NOTICE.md`.
Note: Remotion, used for rendering, has its own license: free for individuals and teams of up to 3, larger companies need to buy one.
