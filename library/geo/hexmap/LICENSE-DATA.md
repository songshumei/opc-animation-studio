# 疆域格子地图的数据来源与许可 · Data sources and licences

代码（`studio/pipeline/hexmap.py`、`jiangshan.py`）随仓库 MIT。生成的地图数据各自跟随来源的许可：

| 文件 | 时段 | 疆域来源 | 许可 |
|---|---|---|---|
| `studio/render/public/geo/hexmap-zhou.json` | 西周—秦统一 | Seshat Cliopatria，按 `zhou.toml` 的城邑归属修正 | CC BY 4.0（署名：Seshat Global History Databank） |
| `studio/render/public/geo/hexmap-qinhan.json` | 秦—西晋统一 | 江山时序 jiangshan-map 政权层（DeanChensj），按 `qinhan.toml` 修正 | GPL-3.0 |

两份都用 Natural Earth 的陆地和河流（公有领域）。

- 江山时序的**战国快照和州郡/道路/省级边界**来自 CHGIS 与 Hartwell 数据，只限学术、非商业使用：`jiangshan.py` 不读这些，我们也不用。
- 用了哪份数据，视频片尾或简介要写一行出处，例如：
  「疆域数据改编自 Seshat Cliopatria（CC BY 4.0）」或「疆域数据改编自江山时序 jiangshan-map（GPL-3.0）」。

Code is MIT. Generated map data follows its source: Cliopatria-based files are CC BY 4.0, jiangshan-based files are GPL-3.0.
jiangshan-map's Warring States and prefecture layers (CHGIS / Hartwell, non-commercial) are never read.
