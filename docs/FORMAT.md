# 作品包 1.0 · 作者指南

作品的内容、交互和素材都可以用普通文本编辑器维护。下列两种方式均使用同一个编译器。开始前在项目根目录安装依赖，运行环境见 [README](../README.md)。

## 方式一　创建线性作品

```sh
npm run books -- new riverside "河边的信"
npm run books -- validate riverside
npm run books -- preview riverside
```

修改 `books/riverside/manifest.json` 中的作者、简介、语言和版权信息。在 `content/chapters.md` 写正文。按文档次序阅读时不需要任何规则。单个 Markdown 文件也能直接导入。下面的命令会新建另一个作品，已有同名目录会被拒绝。

```sh
npm run books -- import copy-of-river books/riverside/content/chapters.md "河边的信 · 试读"
```

### 正文约定

- UTF-8 文本。每个节点以独占一行的 `### stable-id` 起始，接下来写正文，直至下一个标识。三级标题专供分节，代码示例中也要避免原样单列这个标记。正文可用其他级别的标题、段落、强调、列表、引用、图片和链接。原始 HTML 不运行。
- 没有三级标题时，整篇正文使用 `intro`。首个标识前的非空文字也会成为 `intro`。每节须有正文。
- 节点 ID 始终是字符串，可以使用字母、中文、数字、点、下划线和连字符，以字母、文字或数字开头。例如 `"1"`、`"prologue"`、`"chapter-001"`。不要把易变的标题充当存档主键。显示名放在 `nodes.json` 的 `title`，连续节点可用相同的 `chapter` 分组。
- 包名只用小写英文字母、数字和连字符，首位不能是连字符。请保持目录名与清单中的 `id` 一致。JSON 使用双引号，不含注释或尾逗号。

## 方式二　制作一个可运行的选择故事

新建 `books/lighthouse/`，按以下四个文件保存。第一处选择决定是否拿到灯。抵达山道后，只有持灯者能走夜路。两个结局共用一套属性与道具逻辑。

### manifest.json

```json
{
  "formatVersion": "1.0",
  "id": "lighthouse",
  "version": "1.0.0",
  "title": "山道的灯",
  "author": "互动书架编辑部",
  "language": "zh-CN",
  "description": "在最后一班渡船出发前赶到码头。",
  "copyright": "本项目原创教学示例。",
  "start": "home",
  "features": ["branching", "variables", "inventory", "endings", "notes"],
  "theme": "paper",
  "style": { "accent": "#344d51", "unit": "幕" }
}
```

### content/chapters.md

```markdown
### home

灶上还煨着一壶茶。你推门听见汽笛，旧油灯就挂在门后。

### hill

山道已经暗了。远处有船灯在水面上摇。

### quay

船夫接过你的油灯，腾出一只手，稳稳地把你拉上船。

### dawn

第一声鸡啼时，隔岸的雾散了。你提着冷茶，踏上清晨的第一班船。
```

### rules/index.json

```json
{
  "formatVersion": "1.0",
  "variables": { "minutes": { "label": "剩余分钟", "initial": 8, "min": 0 } },
  "items": { "lamp": { "label": "油灯", "description": "能照清夜路。" } }
}
```

### nodes.json

```json
{
  "formatVersion": "1.0",
  "nodes": [
    {
      "id": "home",
      "title": "门口",
      "choices": [
        {
          "text": "点灯出发",
          "to": "hill",
          "effects": [
            { "reason": "点灯用时", "action": { "add": "minutes", "by": -2 } },
            { "once": "get-lamp", "reason": "从门后取下", "action": { "give": "lamp" } }
          ]
        },
        { "text": "拎上茶壶出发", "to": "hill" }
      ]
    },
    {
      "id": "hill",
      "title": "山道",
      "choices": [
        {
          "text": "照亮小路",
          "to": "quay",
          "when": { "all": [{ "item": "lamp" }, { "variable": "minutes", "op": "gte", "value": 5 }] }
        },
        { "text": "在亭子里等天亮", "to": "dawn", "when": { "not": { "item": "lamp" } } }
      ]
    },
    { "id": "quay", "title": "渡口", "ending": { "id": "night", "title": "赶上夜船" } },
    { "id": "dawn", "title": "清晨", "ending": { "id": "morning", "title": "天亮再走" } }
  ]
}
```

```sh
npm run books -- validate lighthouse
npm run books -- preview lighthouse
npm run export -- lighthouse
```

## 数据契约

作品格式 `formatVersion` 当前为字符串 `"1.0"`。清单的 `version` 是作品版次，对应存档的 `edition`。存档自己的 `version` 是数字，当前写入 `2`，也读取 `1`。v2 增加必填的 `bookFormat`。本地进度按作品 ID 与阅读模式分别保存，恢复时再校验版次。

| 文件 | 用途 | JSON Schema |
| --- | --- | --- |
| `manifest.json` | 必需。可补充 `translator`、`subtitle`、`cover`、`locales`、`sources`、`extensions` | [manifest](../schema/manifest-1.0.json) |
| `content/chapters.md` | 必需。分节顺序与正文 | 编译器检查分节，正文进入 [book](../schema/book-1.0.json) |
| `nodes.json` | 节点标题、条件分支、谜题、结局、媒体、注释及分组 | [nodes](../schema/nodes-1.0.json) |
| `rules/index.json` | 属性、物品、全局结局、成就及版次迁移 | [rules](../schema/rules-1.0.json) |
| `knowledge/*.json` | 每份文件含 `formatVersion` 和 `entities` | [knowledge](../schema/knowledge-1.0.json) |
| `locales/<code>/strings.json` | 译本书名、简介、节点标题、选择文字 | [locale](../schema/locale-1.0.json) |
| `locales/<code>/chapters.md` | 按同一组 ID 编写译文 | 校验节点与选项数量 |
| 存档 JSON | 书、模式、版本、定位与行程快照 | [v2](../schema/save-2.0.json) · [v1](../schema/save-1.0.json) |

机器生成内容和人工输入遵循同一规范。生成包时，先生成正文及稳定 ID，再生成元数据、引用和素材清单。运行 `npm run books -- validate <id>` 检查跨文件关系。通过后运行 `npm run books -- index` 编译数据与别名索引，再运行故事路径测试。Schema 只能约束结构，不能证明谜题有唯一答案、所有条件均可满足或史料可信。

### 跨版迁移

更新清单版次时，在 `rules/index.json` 中声明从旧版本到当前版的唯一迁移路径。下面是一个字段片段，假设当前版为 `1.2.0`，旧节点改名为 `quay`，新增数值变量 `trust`，并保留其余 ID。

```json
{
  "migrations": [
    { "from": "1.0.0", "to": "1.1.0" },
    {
      "from": "1.1.0", "to": "1.2.0",
      "nodes": { "pier": "quay" },
      "defaults": { "trust": 0 }
    }
  ]
}
```

- 只修订字词且状态兼容时，仍需显式声明 `from` 和 `to`。系统不按版号大小推断兼容性。
- `nodes`、`variables`、`items`、`flags`、`once`、`achievements`、`endings` 都使用旧 ID 到新 ID 的映射。未列 ID 保留。只在 `defaults` 为新增变量提供类型和范围合法的初值。当前状态、历史快照和变更记录同步转换，已发生的事件不会重复执行。
- 自动档、导出文件和书签优先使用段落定位。没有 `locator` 时回退到像素位置 `position`。正文布局大改时可在迁移步骤设置 `resetPosition: true`，清除存档的段内位置并从当前节开头阅读。缺少版次的旧书签只能按原节点 ID 查找。
- 发布前运行 `npm run validate` 并使用上一版的原书模式和自由探索模式存档实测。循环、分叉、冲突、无效目标或缺少路径会阻止相关迁移。需要回退阅读器时使用备份的旧档。当前没有 v2 降级写回 v1 的工具。

### 模块和执行顺序

- `features: []` 就能阅读、搜索、查目录、加书签和存取进度。未启用 `branching` 时按正文顺序翻页，跳过 `reference: true` 的附录。启用后显式写出口，`explore` 可另开自由探索模式。
- 在 `variables` 声明数字、布尔或字符串初值。数字可设 `min` 和 `max`。`inventory` 保存唯一物品。避免对变量、物品使用相同 ID。`puzzles` 配合 `branching`，`endings` 和 `achievements` 分别控制结局及成就。
- 选择先检查 `when`。条件可写 `variable/op/value`、`item`、`visited`、`flag` 或 `from`，后者指向进入当前节点时的来源。比较使用 `eq/ne/lt/lte/gt/gte`，大小比较限数字。`all`、`any` 接收一组原子条件，`not` 接收一个原子条件，1.0 保持单层组合。
- 选择先执行 `effects`，出发事件如已触发全局终止规则，就留在原节点。否则进入目标，更新 `time`、依次执行 `enter`、登记访问、检查全局和节点结局、更新成就并记录快照。全局结局按数组顺序取首次命中。自由探索跳过全局终止判定，保留节点结局。
- 事件有 `reason` 和 `action`，可加 `when` 及本次行程唯一的 `once`。动作包括 `add/by`、`set/to`、`give`、`take`、`flag`。没有 `once` 的事件每次满足条件都会执行。`tag` 可为主要选择添加可解释的路线标签。
- 谜题对象形如 `{"prompt":"输入站号","answer":"07","to":"quay","when":{"item":"lamp"}}`。答案按 Unicode NFKC 规范化并去除首尾空白，保留前导零。静态作品数据对本机可见，防剧透只约束阅读界面。结局可写 `epilogue` 指向尾声节点。
- `engine(book, plugins)` 接受宿主程序注册的 `afterStep` 钩子。插件收到步骤副本。`extensions` 保存模块配置，JSON 不执行脚本。

### 知识、素材和主题

- `glossary` 用于行内查词。`characters`、`timeline`、`map`、`relationships` 分别控制人物、事件、地图和关联入口。实体 `type` 是自由文本。内置人物、事件、地点分类使用“人物”“事件”“地点”。示例见[推理作品](../books/platform/knowledge)和[奇幻作品](../books/bells/knowledge)。
- 实体须有 `id/type/name/description/source`。来源写 `label`，可附 HTTP 或 HTTPS 的 `url`。`aliases` 是别名，`related` 指向其他实体，`nodes` 关联正文。`unlock` 使用同一条件模型。`since` 和按时间升序的 `revisions` 依赖当前行程的 `time`。允许 YYYY、YYYY-MM、YYYY-MM-DD。展示文字另用 `date` 和 `alternateDate`。
- 书内资源放在 `assets/`，写成 `assets/images/pier.jpg`。Markdown 图片可用 `![码头](assets/images/pier.jpg)`。节点的 `images` 可附 `caption/credit/category`，`illustrations` 开启图版目录。`audio` 用于播放本地音频，`video` 是节点视频路径。`annotations` 是段后注释数组。`images/` 前缀仅为沿用仓库公共图像路径。
- `theme` 可选 `paper/white/warm/night`。`style` 可配六位十六进制强调色 `accent`、扉页图 `art`、图注 `caption`、展示书名 `coverTitle`、题签 `kicker`、章节单位 `unit`、历程标题 `journey`、对照分类 `compareType`、路线提示 `routeNote` 和引导 `guide`。地图另给 `map.image` 和 `map.caption`。`notes` 开启划线和笔记，`narration` 启用系统朗读。
- 多语言示例见 [tide](../books/tide)。1.0 共享规则与实体，译本支持书名、简介、标题、选项和正文，尚未提供整套界面及所有知识字段的翻译。

## 检查和导出

`npm run validate` 只校验。错误会中止编译，包含坏跳转、重复 ID、越界初值、未声明物品、失效词条关联、缺失文件等。无出口、结构不可达和自循环会给出提示。结构遍历忽略运行条件，复杂作品仍应写可重复的路径测试，见 [tests](../tests)。

`npm run books -- schema` 更新通用 JSON Schema。`npm run prepare:books` 编译整个书架、译本及索引。`npm run export -- <id>` 输出单书，`npm run build` 输出整个书架。生产目录不会直接复制原始稿和未引用图像。完整操作与离线边界见 [README](../README.md)。
