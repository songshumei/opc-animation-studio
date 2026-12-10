# 音效 / 音乐素材库

音效、环境声、音乐短句、背景音乐，全部从原始出处下载（OpenGameArt、Kenney、Kevin MacLeod 等），只收 CC0：作者放弃版权，可商用、可修改，**不需要署名**。

- `sources.toml`：出处清单（我们维护），每项有作者、授权、原始页面、下载地址、中文分类和用途。
- `verified.json`：`sound_library.py verify` 打开每个原始页面核对授权的结果。
- `catalog.json`：每个音频文件一行（id、文件、类型、中文分类、标签、时长、授权、作者），由 `sound_library.py catalog` 生成。
- `CREDITS.md`：出处列表，供查阅。
- `audio/`：音频文件，不进版本库。新装的工作区运行 `studio/tools/fetch-sound.sh` 下载。

加新素材：在 `sources.toml` 里加一项（授权必须是 CC0，页面上要能看到），然后运行
`python3 studio/pipeline/sound_library.py all`。
