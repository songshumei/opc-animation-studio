# 地图数据

## 选型（2026-12-05）

| 来源 | 用法 | 许可 |
|---|---|---|
| Natural Earth 1:10m | 海岸线、陆地、河流、湖泊、山脉和地形区轮廓（`pipeline/geo.py`） | 公共领域 |
| 江山时序 Jiangshan Atlas（github.com/DeanChensj/jiangshan-map） | 地形晕渲瓦片（`pipeline/relief.py`）；公元前 403 年以后的历代疆域（待接入） | GPL-3.0，需署名 |
| `places.json`（本库自建） | 古地名、今地名、经纬度 | 自有 |

不用的：
- jiangshan-map 的郡、州、府一级边界：来自 CHGIS，仅限非商业使用，开了广告的 YouTube 视频不符合。
- jiangshan-map 的现代省界：来自阿里云 DataV，受其条款约束。
- 367_lab-chinese-map：仓库没有许可证，默认保留所有权利。

jiangshan-map 从公元前 403 年开始，**没有西周和春秋**。这一段的疆域只能用 `places.json` 的点位加上示意范围（虚线色块，标注“示意”）。

## 署名

画面右下角会打上一行小字：“地形：江山时序 Jiangshan Atlas / Natural Earth · 古地名位置为示意”。每集视频简介还要写上：

> 地图：Natural Earth（公共领域）；地形晕渲来自江山时序 Jiangshan Atlas（GPL-3.0），https://github.com/DeanChensj/jiangshan-map ，基于 SRTM / GMTED2010 / ETOPO1。

## 重建

```
python3 -I pipeline/geo.py <natural-earth-geojson 目录> north-china
python3 -I pipeline/relief.py <jiangshan 地形瓦片目录> 7 north-china
```
