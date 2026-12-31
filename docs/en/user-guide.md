# User guide

[中文](../zh-CN/user-guide.md)

Animation Studio turns a subject into an animated series, episode by episode: **you set the direction and approve each step, an AI writes the script and the storyboard, and your computer voices, animates and exports the finished film.**

Everything happens in the web page; no command line except for the one-time install.

> **Interface language**: the interface is in English or Chinese; switch with the 🌐 button at the right end of the status bar. The AI writes scripts and narration in the project's main language (set in the project settings).

> **First time?** Under 📁 Projects on the left there is **「示例：周朝八百年」** (Example: 800 years of Zhou, in Chinese): a 45-second opening with narration, voice and storyboard already written, and the first steps already approved. Open it, walk through section 2 below, then press play in the preview. In ten minutes you'll know how an episode is made.

![First start](../img/en/welcome.png)

---

## 1. Making an episode, start to finish

```
You                          AI (in the AI chat)                 Computer
───────────────────────      ─────────────────────────────       ─────────────────
create a project, settings
                             research → write the knowledge map
read it, click Approve
                             write the series storyline
approve
create episode 1
                             segments → scenes → narration       voices every line
approve step by step                                             draft preview
                             storyboard (picture of every shot)  draft preview
watch shot by shot in the
preview, comment or click
"Approve this shot"
click Export                                                     renders, joins, adds music
                                                                 automatic film QC
download video and subtitles, publish
```

Steps marked with a 🛡 shield are **gates**: when the AI finishes one, it stops and waits for you to click **Approve** before writing on. Choose which steps are gated in the project settings under **Human gates**.

---

## 2. The interface

**The icons down the left edge:**

| Icon | What it is |
|---|---|
| 📁 Projects | Open a project (top) and the asset library: characters, scenes, props (bottom) |
| 💬 AI chat | A floating chat window. Talking to the AI and asking it to write things happens here |
| ⚙ Job queue | Voicing, rendering and export jobs, running and waiting |
| 🔀 Versions | Your changes; **Commit** saves them as a version you can go back to |
| 📄 Files | Edit the raw files directly (rarely needed) |
| ❓ Help | This guide |

**The workbench in the middle**: once a project is open, the left side is a tree from top to bottom, **series → episode → segment → scene → line → shot**; click a level to expand it. The toolbar's **Expand to a level** opens everything down to lines or shots at once. The preview is on the right.

![Workbench](../img/en/workbench.png)

**The status bar at the bottom**: the right side shows what the computer is busy with (e.g. "Export episode · Render 37/314"); click it to open the job queue.

**Text too small?** The **Size** menu in the status bar scales the whole interface (90%–200%); on high-resolution screens try 125% or 150%.

**No save button to look for**: click any text in the workbench to edit it; it saves by itself. **Ctrl+Z undoes, Ctrl+Shift+Z redoes.**

---

## 3. Bring the AI online (read this)

The **AI chat** in the web page needs an AI assistant behind it: an **AI coding assistant** installed on your computer that can read and write a folder.

1. On your computer, start the AI coding assistant and **open the install folder `opc-animation-studio`** (where you chose at install time; installs from before December 2026 have it in your home folder as `animation-studio`).
2. Tell it: **"go online for the web chat"** (or in Chinese 「上线网页对话」).
3. Back in the web page, open 💬 AI chat; when the top shows **AI online** you're set.

![The AI chat window](../img/en/chat.png)

- Messages sent while the AI is offline are kept and handled once it comes online.
- To stop, tell the AI coding assistant "go offline".
- When the AI replies it knows **which project, episode, line and shot you have open**, so you can simply say "make this line shorter" or "turn this shot into a night scene".

---

## 4. Your first episode from scratch

### ① Create a project

📁 Projects → **＋ New project**. Fill in a name (e.g. "Tang dynasty history"), a one-line goal and the planned number of episodes.

The project settings open next (the ⚙ on the right of the workbench's series row); take two minutes to fill them in:

![Series settings](../img/en/settings.png)

| Setting | What to enter |
|---|---|
| Audience, genre | Who it's for and in what style (the AI follows it when writing) |
| Target length per episode | e.g. 8 minutes |
| Global script requirements | Tone, taboos, things that must appear; how many internet memes |
| Human gates | Ticked steps make the AI stop and wait for your approval (beginners: tick them all) |
| Voice | Voice and speed. Changing it re-voices every line |
| Music | A background track and its volume, or tick "no music" |
| Unified art style | The image style for the asset library (used when generating character and scene cards). The B1–B9 code styles are not chosen here; see section 6 |

### ② Knowledge map

In 💬 AI chat say: **"make a knowledge map for this project"**.

The AI researches and writes a timeline and the causes linking people and events. When it's done, open **Knowledge map** under the series in the workbench and read it. Fix anything wrong directly, or tell the AI. If it's fine, click **Approve** in the **Production flow**.

> The series row of the workbench has two buttons on the right: ⚙ **settings**, and **Production flow**: a flow chart of where every step stands and what comes next. Whenever you don't know what to do, open it and look at **Next**.

![Production flow](../img/en/flow.png)

### ③ Series storyline

Say: **"write the series storyline"**. The AI writes the central question of the series, the metaphor that runs through it, and what each episode covers. Read it and approve.

### ④ Create an episode: segments, scenes, narration

In the workbench the episode list shows **Planned · click to create**; click it to create episode 1. Then tell the AI, one at a time:

1. **"split ep01 into segments"**: the AI divides the episode into segments, each with a planning card (what it covers, how long).
2. **"split ep01 into scenes"**: each segment is split into scenes. **The first scene is the hook**: within the first seconds it must raise a question that makes people keep watching. The workbench checks this automatically and marks it red if it falls short.
3. **"write the ep01 narration"**: the AI writes the lines from each scene's key points.

Read each step before approving. You can edit the narration directly:

- Change a line and **it is re-voiced automatically**; a few seconds later you can hear it in the preview.
- Words wrapped in **【】** are highlighted in the subtitles.
- Lines spoken by a character rather than the narrator can use that character's voice.

To have the AI look it over: click the 💬 button on the episode row ("Have the AI review this episode's narration"). The AI comments in the chat without changing anything.

### ⑤ Characters, scenes, props

Characters, scenes and key props that appear more than once each get a card in the **asset library**. Every shot then refers to that card, so a character looks the same in every shot.

- **New character**: asset library → new character opens the **Character workshop**:

  ![Character workshop](../img/en/workshop.png)

  1. pick an art style;
  2. pick an ethnicity;
  3. click a **character archetype card** (sets the identity and key features);
  4. lock the details you want to keep and click **Re-roll details** for the rest.

  When you're happy, click **＋ Save as new character**.
- **New scene / prop**: asset library → new scene / prop; describe the look clearly (face, age, clothing colors; for scenes the layout, furnishing, light).
- **Derive**: on a character card click **⑂ Derive similar** to make a similar new one (say, two brothers): sex, clothing and colors stay locked; click **🎲 Re-roll unlocked** for new features.
- **Images**: **Generate** on a card calls an image service (**this costs money; a dialog asks first**). When you're happy click **Finalize**; after that the look is fixed.

> In the Q-style stick figure, whiteboard, pixel and retro TV styles the characters are drawn by the computer: **no images to generate, nothing to pay.**

### ⑥ Storyboard

Say: **"storyboard ep01"**, or "storyboard segment 2 of ep01" for one segment. The AI gives every line its shots: which picture template, who is in the picture, what they do.

Then the computer makes a **draft** automatically (low resolution, fast). Play it in the preview above the workbench:

- **Click a scene** to loop just that scene; click **Play this segment** on a segment row to play all its scenes in a row.
- **Preview modes** (in the shot settings):
  - **Block preview**: boxes instead of pictures, the fastest;
  - **Full preview**: drawn live in the browser;
  - **Draft video**: the rendered low-resolution version;
  - **Final**: the rendered high-resolution version.

### ⑦ Watch shot by shot and approve

Expand the workbench to **With the shots**; next to every line are its shot cards (what the shot shows, what it sounds like):

![Expanded to shots](../img/en/shots.png)

Approval has two levels:

- **The written storyboard**: under each shot card are **Agree** and **Comment**. Comments go to the AI chat; once the AI has made the change it marks them handled.
- **After seeing the picture**: click a shot thumbnail to open the shot on the right, play it in the preview, and if it's fine click **Approve this shot**.

You can also just say in the chat "the person in this shot is too small" or "shoot it from behind".

The workbench lists **shots that need something from you** (missing assets, assets not finalized, …); the marks disappear once handled.

### ⑧ Export

- **Export the episode**: the export button on the episode row. The computer renders every needed shot in high resolution, then joins them and adds the voice, music and sound effects. **The first full export takes a few hours** (it uses the computer's CPU); after that only changed shots are re-rendered. Progress shows in the status bar, bottom right.
- **How much of the computer an export uses**: every export asks for the render speed: **leave half for other programs** (about half the CPU cores, the computer stays usable) or **full speed** (all cores but one, much faster, but the computer is sluggish meanwhile). Your last choice is remembered. To change which one is picked by default, add the line `STUDIO_RENDER_SPEED=full` to `local.env` in the program folder. On a Mac the GPU draws the frames automatically; to try the GPU on another computer add `STUDIO_RENDER_GPU=on`, and remove it again if frames look wrong. Restart the program after changing it. Once an export runs, the Job queue on the left shows under its progress bar e.g. “Rendering on 4 / 8 cores (half left for other programs) · drawn on the CPU”.
- **Export one segment**: the export button on the segment row; handy for releasing a trailer first. The same dialog downloads the segment's own `.srt` subtitles, timed from the start of that segment's video.
- **YouTube version**: the video without burnt-in subtitles, plus Chinese and English `.srt` subtitle files (for YouTube captions). The English subtitles come from each line's English translation; the AI can fill them in: "add English subtitles to ep01".
- **English version** (an English-voiced cut of a Chinese series): tick English under **Series settings → Other language versions**, and each episode row gets an **Export English version** button. Every line is re-voiced from its English translation, shots are re-timed to the English narration, Chinese on-screen text (names, signs, title cards) is swapped through the project's on-screen text table `screen.en.toml`, and idiom lines become plain English subtitles. Before exporting, the dialog lists lines and on-screen text still missing a translation; the AI can fill them: "complete the on-screen text table for ep01". The file is `ep-en.mp4`; its subtitles download from the same dialog. The Chinese version's caches and exports are untouched.
- **Cover**: the cover settings on the episode row. **Have the AI write prompts** writes the title text and an image prompt; generate the image elsewhere and upload it. The exported video starts with half a second of the cover.

A notice pops up when the export is done. Click **Exported** on the episode row to see every video, play it online or download it.

### ⑨ Film QC

After a full episode export the computer **runs QC automatically**; the results are at the bottom of the **Exported videos** panel:

- ❌ **Fail**: must be fixed, e.g. the film length is wrong or glyphs are missing.
- ⚠️ **Look at it**: listed for you to check, e.g.:
  - the picture doesn't change for more than 2.5 seconds;
  - a white flash frame;
  - two shots far apart with almost the same composition;
  - the volume is low.
- ✅ **Pass**.

QC only catches technical problems. **Whether it looks good, whether the actions are right, whether the sound is pleasant: you still have to watch and listen yourself.**

### ⑩ Save a version

The 🔀 Versions panel lists every uncommitted change (yours and the AI's). When you finish a stage, write a one-line note and click **Commit** to save a version. To go back later, find that version in the commit history and click **Revert**.

---

## 5. Everyday tasks

**An episode got too long: split it in two**: in the workbench, hover over the segment where the new episode should start and click the split icon, “Split into a new episode from this segment”. That segment and every one after it (with their lines, scenes and shots) move to a new episode; the voice-over and the rendered shots move along, nothing is rendered again, and questions raised in the first episode stay on the HUD in the second. Line and shot ids stay as they are, so the new episode carries on with the same segment numbers (e.g. it starts with segment 4). Only the last episode can be split (a new episode made from one in the middle would sort after the ones that follow it). The cover stays with the original episode. Ctrl+Z undoes the split.

**Changing a line re-renders only its own shots**: after you change a line and it is voiced again, only that line's shots need rendering; the shots after it are not affected.

**Carry a project to another machine**: in the project list, hover over the project and click the download icon on the right, “Export project”. You get a `.zip` with the project and its voice-over, plus the library assets and music it uses. You can include the rendered shots, so the other machine can export the video without re-rendering (the file gets much bigger). On the other machine click the upload icon “Import project” at the top of the project list and pick the zip: it first shows what is inside; if that machine already has the project you choose “import as new” or “replace”, and for library assets that differ you choose which side to keep. Drafts are not in the file; the other machine makes them again by itself. Right after importing, while the status bar says “Refresh status”, give it a moment: the storyboard and preview appear when it is done.

**The voice mispronounces a word**: tell the AI chat "XX is read wrong, it should be duō zhòng". The AI adds it to the project's **pronunciation table**: the voice gets a spelling with the same sound that it reads correctly, while subtitles and script keep the original text.

**What happens when you change a line**: the line is re-voiced → the timeline shifts → shots after it need re-rendering. Drafts are redone automatically; the final version is re-rendered at the next export.

**What costs money**:
- generating images;
- AI polishing and translating prompts.

A dialog **always asks first**; nothing is charged unless you confirm. Voicing, rendering, exporting and QC run on your own computer for free. The AI chat uses your own AI assistant account.

**Undo**: Ctrl+Z in the workbench. For older changes, revert in 🔀 Versions.

**Two people at once**: change the address in the settings to a LAN address and other computers can open it; they need to log in (ask whoever installed it to create an account).

---

## 6. Art styles

The default is **Q-style stick figures**. To use one of B1–B9, tell the AI chat **"use the B9 whiteboard style for this project"**; the AI records it in the project settings and storyboards in that style from then on. (The **Unified art style** setting is the image style of the asset library, not B1–B9.)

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

**The AI chat keeps showing "AI offline"**
The AI coding assistant isn't running, or didn't open the install folder (`opc-animation-studio`). Follow section 3 and say "go online for the web chat" again.

**The preview shows nothing / keeps spinning**
Check the status bar, bottom right, for queued jobs. A shot you just changed needs its draft first: seconds to minutes.

**The export failed**
Read the error on that job in ⚙ Job queue. The most common one is "These lines have no shots yet": storyboard those lines first.

**The export is slow**
The first full export renders every single shot; a few hours is normal. After that only changed shots are re-rendered. You can export one segment first.

**I broke something and want to go back**
Just now: Ctrl+Z. Earlier: 🔀 Versions → History → find the version → **Revert** (commit once more after reverting).

**New computer / backup**
All your content is in `workspace/` inside the install folder; copy the whole folder.
