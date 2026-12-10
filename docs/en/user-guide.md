# User guide

[中文](../zh-CN/user-guide.md)

Animation Studio turns a subject into an animated series, episode by episode: **you set the direction and approve each step, an AI writes the script and the storyboard, and your computer voices, animates and exports the finished film.**

Everything happens in the web page; no command line except for the one-time install.

> **The interface is in Chinese for now.** This guide gives each label in Chinese followed by an English gloss, e.g. 「确认」 (Confirm), so you can find it on screen.

> **First time?** Under 「项目」 (Projects) on the left there is **「示例：周朝八百年」 (Example: 800 years of Zhou)**: a 45-second opening with narration, voice and storyboard already written, and the first steps already approved. Open it, walk through section 2 below, then press play in the preview. In ten minutes you'll know how an episode is made.

![First start](../img/welcome.png)

---

## 1. Making an episode, start to finish

```
You                          AI (in 「AI 对话」 AI chat)          Computer
───────────────────────      ─────────────────────────────      ─────────────────
create a project, settings
                             research → write the knowledge map
read it, click 「确认」
                             write the series storyline
approve
create episode 1
                             segments → scenes → narration      voices every line
approve step by step                                            draft preview
                             storyboard (picture of every shot)  draft preview
watch shot by shot in the
preview, comment or click
「确认这一镜」 (approve shot)
click 「导出」 (Export)                                          renders, joins, adds music
                                                                automatic film QC
download video and subtitles, publish
```

Steps marked with a 🛡 shield are **gates**: when the AI finishes one, it stops and waits for you to click 「确认」 (Confirm) before writing on. Choose which steps are gated in the project settings under 「人工把关」 (Human gates).

---

## 2. The interface

**The icons down the left edge:**

| Icon | What it is |
|---|---|
| 📁 项目 (Projects) | Open a project (top) and the asset library: characters, scenes, props (bottom) |
| 💬 AI 对话 (AI chat) | A floating chat window. Talking to the AI and asking it to write things happens here |
| ⚙ 任务队列 (Job queue) | Voicing, rendering and export jobs, running and waiting |
| 🔀 版本 (Versions) | Your changes; 「提交」 (Commit) saves them as a version you can go back to |
| 📄 文件 (Files) | Edit the raw files directly (rarely needed) |
| ❓ 帮助 (Help) | This guide |

**The workbench in the middle**: once a project is open, the left side is a tree from top to bottom, **series → episode → segment → scene → line → shot**; click a level to expand it. The toolbar's 「一键展开到某一层」 (expand to a level) opens everything down to lines or shots at once. The preview is on the right.

![Workbench](../img/workbench.png)

**The status bar at the bottom**: the right side shows what the computer is busy with (e.g. 「导出整集 · 渲染 37/314」, exporting the episode, rendering 37 of 314); click it to open the job queue.

**No save button to look for**: click any text in the workbench to edit it; it saves by itself. **Ctrl+Z undoes, Ctrl+Shift+Z redoes.**

---

## 3. Bring the AI online (read this)

The 「AI 对话」 (AI chat) in the web page needs an AI assistant behind it: an **AI coding assistant** installed on your computer that can read and write a folder.

1. On your computer, start the AI coding assistant and **open the `animation-studio` folder** (the install put it in your home folder).
2. Tell it: **「上线网页对话」** ("go online for the web chat").
3. Back in the web page, open 💬 AI chat; when the top shows **「AI 在线」 (AI online)** you're set.

![The AI chat window](../img/chat.png)

- Messages sent while the AI is offline are kept and handled once it comes online.
- To stop, tell the AI coding assistant 「下线」 ("go offline").
- When the AI replies it knows **which project, episode, line and shot you have open**, so you can simply say "make this line shorter" or "turn this shot into a night scene".

---

## 4. Your first episode from scratch

### ① Create a project

📁 项目 → **＋ 新建项目** (New project). Fill in a name (e.g. "Tang dynasty history"), a one-line goal and the planned number of episodes.

The project settings open next (the ⚙ on the right of the workbench's series row); take two minutes to fill them in:

![Series settings](../img/settings.png)

| Setting | What to enter |
|---|---|
| Audience, genre | Who it's for and in what style (the AI follows it when writing) |
| Target length per episode | e.g. 8 minutes |
| Global script requirements | Tone, taboos, things that must appear; how many internet memes |
| 人工把关 (Human gates) | Ticked steps make the AI stop and wait for your approval (beginners: tick them all) |
| Voice | Voice and speed. Changing it re-voices every line |
| Music | A background track and its volume, or tick "no music" |
| 统一画风 (Unified art style) | The image style for the asset library (used when generating character and scene cards). The B1–B9 code styles are not chosen here; see section 6 |

### ② Knowledge map

In 💬 AI chat say: **「给这个项目做知识地图」** ("make a knowledge map for this project").

The AI researches and writes a timeline and the causes linking people and events. When it's done, open **知识地图 (Knowledge map)** under the series in the workbench and read it. Fix anything wrong directly, or tell the AI. If it's fine, click **确认 (Confirm)** in 「制作流程」 (Production flow).

> The series row of the workbench has two buttons on the right: ⚙ **settings**, and **制作流程 (Production flow)**: a flow chart of where every step stands and what comes next. Whenever you don't know what to do, open it and look at 「下一步」 (Next step).

![Production flow](../img/flow.png)

### ③ Series storyline

Say: **「写系列主线」** ("write the series storyline"). The AI writes the central question of the series, the metaphor that runs through it, and what each episode covers. Read it and approve.

### ④ Create an episode: segments, scenes, narration

In the workbench the episode list shows 「计划中 · 点击新建」 (planned · click to create); click it to create episode 1. Then tell the AI, one at a time:

1. **「给 ep01 分段」** ("split ep01 into segments"): the AI divides the episode into segments, each with a planning card (what it covers, how long).
2. **「给 ep01 分场」** ("split ep01 into scenes"): each segment is split into scenes. **The first scene is the hook**: within the first seconds it must raise a question that makes people keep watching. The workbench checks this automatically and marks it red if it falls short.
3. **「写 ep01 旁白」** ("write the ep01 narration"): the AI writes the lines from each scene's key points.

Read each step before approving. You can edit the narration directly:

- Change a line and **it is re-voiced automatically**; a few seconds later you can hear it in the preview.
- Words wrapped in **【】** are highlighted in the subtitles.
- Lines spoken by a character rather than the narrator can use that character's voice.

To have the AI look it over: click the 💬 button on the episode row (its tooltip reads 「让 AI 审一遍这一集的旁白」, have the AI review this episode's narration). The AI comments in the chat without changing anything.

### ⑤ Characters, scenes, props

Characters, scenes and key props that appear more than once each get a card in the **asset library**. Every shot then refers to that card, so a character looks the same in every shot.

- **New character**: asset library → new character opens the **角色工坊 (Character workshop)**:

  ![Character workshop](../img/workshop.png)

  1. pick an art style;
  2. pick an ethnicity;
  3. click a **character archetype card** (sets the identity and key features);
  4. lock the details you want to keep and click 「换细节重生」 (re-roll details) for the rest.

  When you're happy, click 「＋ 存为新角色」 (save as new character).
- **New scene / prop**: asset library → new scene / prop; describe the look clearly (face, age, clothing colors; for scenes the layout, furnishing, light).
- **Derive**: on a character card click 「⑂ 派生相似角色」 (derive a similar character) to make a similar new one (say, two brothers): sex, clothing and colors stay locked; click 「重掷未锁定的」 (re-roll the unlocked parts) for new features.
- **Images**: 「生成」 (Generate) on a card calls an image service (**this costs money; a dialog asks first**). When you're happy click **定稿 (Finalize)**; after that the look is fixed.

> In the Q-style stick figure, whiteboard, pixel and retro TV styles the characters are drawn by the computer: **no images to generate, nothing to pay.**

### ⑥ Storyboard

Say: **「给 ep01 写分镜」** ("storyboard ep01"), or 「给第 2 段写分镜」 for segment 2 only. The AI gives every line its shots: which picture template, who is in the picture, what they do.

Then the computer makes a **draft** automatically (low resolution, fast). Play it in the preview above the workbench:

- **Click a scene** to loop just that scene; click 「连播这一段」 (play this segment) on a segment row to play all its scenes in a row.
- **Preview modes** (in the shot settings):
  - **方块预览 (Block preview)**: boxes instead of pictures, the fastest;
  - **完整预览 (Full preview)**: drawn live in the browser;
  - **草稿视频 (Draft video)**: the rendered low-resolution version;
  - **正式版 (Final)**: the rendered high-resolution version.

### ⑦ Watch shot by shot and approve

Expand the workbench to 「镜头」 (shots); next to every line are its shot cards (what the shot shows, what it sounds like):

![Expanded to shots](../img/shots.png)

Approval has two levels:

- **The written storyboard**: under each shot card are 「**同意**」 (Agree) and 「**写意见**」 (Comment). Comments go to the AI chat; once the AI has made the change it marks them handled.
- **After seeing the picture**: click a shot thumbnail to open the shot on the right, play it in the preview, and if it's fine click **「确认这一镜」 (Approve this shot)**.

You can also just say in the chat "the person in this shot is too small" or "shoot it from behind".

The workbench lists **shots that need something from you** (missing assets, assets not finalized, …); the marks disappear once handled.

### ⑧ Export

- **Export the episode**: the export button on the episode row. The computer renders every needed shot in high resolution, then joins them and adds the voice, music and sound effects. **The first full export takes a few hours** (it uses the computer's CPU); after that only changed shots are re-rendered. Progress shows in the status bar, bottom right.
- **Export one segment**: the export button on the segment row; handy for releasing a trailer first.
- **YouTube version**: the video without burnt-in subtitles, plus Chinese and English `.srt` subtitle files (for YouTube captions). The English subtitles come from each line's English translation; the AI can fill them in: 「给 ep01 补英文字幕」 ("add English subtitles to ep01").
- **Cover**: the cover settings on the episode row. 「让 AI 写提示词」 (have the AI write the prompt) writes the title text and an image prompt; generate the image elsewhere and upload it. The exported video starts with half a second of the cover.

A notice pops up when the export is done. Click 「已导出」 (Exported) on the episode row to see every video, play it online or download it.

### ⑨ Film QC

After a full episode export the computer **runs QC automatically**; the results are at the bottom of the 「已导出的视频」 (Exported videos) panel:

- ❌ **Fail**: must be fixed, e.g. the film length is wrong or glyphs are missing.
- ⚠️ **Look at it**: listed for you to check, e.g.:
  - the picture doesn't change for more than 2.5 seconds;
  - a white flash frame;
  - two shots far apart with almost the same composition;
  - the volume is low.
- ✅ **Pass**.

QC only catches technical problems. **Whether it looks good, whether the actions are right, whether the sound is pleasant: you still have to watch and listen yourself.**

### ⑩ Save a version

The 🔀 版本 (Versions) panel lists every uncommitted change (yours and the AI's). When you finish a stage, write a one-line note and click **提交 (Commit)** to save a version. To go back later, find that version in the commit history and click 「回退」 (Revert).

---

## 5. Everyday tasks

**The voice mispronounces a word**: tell the AI chat "XX is read wrong, it should be duō zhòng". The AI adds it to the project's **pronunciation table**: the voice gets a spelling with the same sound that it reads correctly, while subtitles and script keep the original text.

**What happens when you change a line**: the line is re-voiced → the timeline shifts → shots after it need re-rendering. Drafts are redone automatically; the final version is re-rendered at the next export.

**What costs money**:
- generating images;
- AI polishing and translating prompts.

A dialog **always asks first**; nothing is charged unless you confirm. Voicing, rendering, exporting and QC run on your own computer for free. The AI chat uses your own AI assistant account.

**Undo**: Ctrl+Z in the workbench. For older changes, revert in 🔀 版本 (Versions).

**Two people at once**: change the address in the settings to a LAN address and other computers can open it; they need to log in (ask whoever installed it to create an account).

---

## 6. Art styles

The default is **Q-style stick figures**. To use one of B1–B9, tell the AI chat 「**这个项目用 B9 白板画风**」 ("use the B9 whiteboard style for this project"); the AI records it in the project settings and storyboards in that style from then on. (The 「统一画风」 setting is the image style of the asset library, not B1–B9.)

| Style | Looks like | Images needed? |
|---|---|---|
| Q-style stick figures (default) | Big round-headed stick figures, maps, old books | **No** (drawn by the computer) |
| B1 Minimal line | Near-white paper, thin black lines, slender stick figures, big text | Yes |
| B2 Color hand-drawn | Warm paper, soft colorful everyday scenes | Yes |
| B3 Retro TV | Dark background, white pictogram figures, old TV signal feel | **No** (drawn by the computer) |
| B4 Survival drama | Black outlines and flat color, white-gloved figures, tense short shots | Yes |
| B5 Avatar explainer | Your avatar presenting bottom right, figures acting on the left | Yes (the presenter) |
| B6 Dynamic meme | Hand-drawn meme characters, big-world camera moves, best in portrait | Yes |
| B7 Pixel theater | Pixel game look, pixel type | **No** (drawn by the computer) |
| B8 Myth cel | Cartoon characters, warm golden light, suits myth and history | Yes |
| B9 Whiteboard | Drawn stroke by stroke with one pen, with drags and retyping | **No** (drawn by the computer) |

Every style has its own production spec and acceptance criteria (`styles/<style>/en/`), which the AI follows when storyboarding.

---

## 7. Glossary

| Term | Meaning |
|---|---|
| Series / project | A whole set of films, e.g. "800 years of Zhou" |
| Episode | One complete video, e.g. episode 1 |
| Segment | A large part of an episode (a few minutes); can be exported on its own |
| Scene | A small unit within a segment, making one point |
| Line | One sentence of narration, voiced as one clip |
| Shot / storyboard | The picture for a line; a line can have several shots |
| Hook | A question or contrast in the first seconds that makes people keep watching |
| Knowledge map | The AI's research: timeline, people, causes |
| Series storyline | What the series is about and how episodes connect |
| Gate / approve | You've read it and agreed. If an earlier step changes, later approved steps ask you to look again |
| Asset | A card for a character, scene or prop (with prompts and images) |
| Finalize | Fix an asset's look so it doesn't change casually |
| Draft | A fast low-resolution version, ready minutes after a change, for checking rhythm |
| Final | The high-resolution version, rendered at export |
| Pronunciation table | Misread words → spellings the voice reads correctly |
| Style pack | Everything about one art style: look, parameters, production spec, acceptance criteria |
| Commit | Save the current changes as a version |

---

## 8. FAQ

**The AI chat keeps showing 「AI 离线」 (AI offline)**
The AI coding assistant isn't running, or didn't open the `animation-studio` folder. Follow section 3 and say 「上线网页对话」 again.

**The preview shows nothing / keeps spinning**
Check the status bar, bottom right, for queued jobs. A shot you just changed needs its draft first: seconds to minutes.

**The export failed**
Read the error on that job in ⚙ 任务队列 (Job queue). The most common one is 「这些旁白还没有镜头」 (these lines have no shots yet): storyboard those lines first.

**The export is slow**
The first full export renders every single shot; a few hours is normal. After that only changed shots are re-rendered. You can export one segment first.

**I broke something and want to go back**
Just now: Ctrl+Z. Earlier: 🔀 版本 → commit history → find the version → 回退 (Revert) (commit once more after reverting).

**New computer / backup**
All your content is in `workspace/` inside the install folder; copy the whole folder.
