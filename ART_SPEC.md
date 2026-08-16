# 卡面 AI 出图规范（v1）

## 图片规格

| 项目 | 要求 |
| --- | --- |
| 比例 | 竖版 3:4（推荐 1024×1536，最低 768×1024） |
| 格式 | PNG（透明底优先）或高质量 WebP/JPG |
| 角色卡 | 透明底或深海底，**人物主体居中偏上**（卡片会裁切上下边缘） |
| 场景卡 | 满幅构图，主体居中 |
| 文件命名 | `assets/card_<英文id>.png` |

> 卡片显示时采用 `object-fit: cover`，上下会被裁掉约 10%，构图时四周留安全边距。

## 角色一致性锚点（每次出图必用）

鲸鱼娘 = 以下要素的固定组合，**改衣服/姿势/场景，不改脸和基础设定**：

- 蓝发（深蓝→浅蓝渐变）、长发
- 瞳孔：海蓝色/青色
- 白色×深海军蓝女仆装，鲸尾主题装饰（发饰/裙摆/袖口）
- 身后有鲸鱼尾巴（情绪外显器官）
- 海洋元素：泡泡、光柱、浪花、小鱼
- 画风：日系二次元，米哈游/棕色尘埃2 方向的精致厚涂

## 提示词模板（英文版，AI 工具用）

```
masterpiece, best quality, 1girl, (long gradient blue hair), ocean blue eyes,
whale maid, white and navy maid outfit with whale tail motif, whale tail behind her,
deep sea background, soft god rays from surface, floating bubbles,
anime style, highly detailed, sharp focus
```

**皮肤变体**：在 base 后追加 `[outfit/pose/scene]`，例如：

- `casual hoodie, sitting on a sunken ship` → 休闲皮肤
- `seductive pose, leaning back, wet shirt` → 涩涩差分（见下）
- `school uniform, underwater classroom` → 校园主题
- `wedding dress, coral reef, glow particles` → 婚服主题

## 涩涩差分（可选进阶）

- 用同一 base + `seductive, mature, (pose), revealing outfit` 等
- 建议单独放 `assets/r18/` 目录，作为**独立 Mod 卡包**分发（游戏本体纯净，社区自己打）
- 注意 AI 平台的内容政策与商用条款

## 录入流程（3 步）

1. 图片丢进 `assets/`，命名 `card_<id>.png`
2. 编辑 `cards-data.js`，在 CARD_DB 数组里加一条：
   ```js
   { id: "whale_xxx", name: "鲸鱼娘 · 皮肤名", rarity: "SR", type: "character", img: "assets/card_xxx.png", filter: "none", desc: "一句话描述" },
   ```
3. 刷新游戏，用 `card-studio.html` 检查卡面效果 → 进游戏抽卡验证

## 快速预览工具

双击打开 `card-studio.html`：展示全部卡面+稀有度框，**点击任意卡槽可从本地选图预览**（不修改游戏文件），筛选出构图合格的图再录入。
