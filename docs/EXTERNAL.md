# 从作品问题开始开发 · 0.4.0

新行为先在独立作品仓库给出可复现路线和预期状态。只有跨作品成立的部分进入引擎。用小型原创样例在本仓库复现，再回到完整作品复测。通用仓库持续运行三部示例、作者工具与导出隔离测试。不要将外部底稿、图像或特定历史规则放进这里。

## 两个项目如何连接

使用 Node 24。在本仓库运行 `npm ci`。相邻的作品仓库通过 `file:../interactive-book-engine` 引用本地工作副本，也可以使用指向引擎检出的其他相对路径。两边独立安装，作品版本由作者管理。当前包以 Node 的 TypeScript 支持直接运行源文件。编译工具和 Vite 来自引擎本地安装，暂不发布 npm 包。

作品目录沿用 [Book Format 1.0](FORMAT.md)，主清单加以下配置。存档写入 v2，可按声明读取 v1。作品版次变化时在 rules/index.json 中声明迁移路径。

```json
{
  "extensions": {
    "engine-version": "0.4.0",
    "distribution": "local-only",
    "diagnostics": true,
    "reader-events": true
  }
}
```

- `interactive-book-engine/books` 的 `compile(folder)` 读取正文、节点、规则和知识库。`/model` 与 `/validate` 提供类型、Schema、结构图和警告。
- `/core` 的 `engine(book)` 提供 start、choices、choose、solve、jump、rewind、inspect。inspect 返回独立副本，包含来源、原选项序号、条件结果、谜题是否可用、事件变化及中断类型。它不提供谜底。附录、手工标注的待校勘处与正常结局不会被判作无可用出口。
- `/knowledge` 提供 visibleEntities、buildIndex、searchEntities。先按可见状态过滤，再搜索。人物显示保留现有类型约定，事件按 since 排列。地图沿用 map 与 position，关系沿用 related 和 revisions。
- `/saves` 提供 save、restore、migrateLegacy。旧记录缺少逐步余额时只保留最终余额。对能确认的出发计分和来源限定计分恢复一次性标记。
- `/local` 的 `buildLocal(folder)` 严格匹配引擎版本，仅构建单语作品。目录布局为项目下的 books/id 和 public/images，作品自有资源也可放在 books/id/assets。输出仅写入该书的 .reader-local，原稿不进入运行目录。`serveLocal(folder, port)` 绑定 IPv4 回环地址。此构建关闭离线服务工作线程以避免残留旧版页面。
- 公开 prepare 和 export 拒绝 distribution 为 local-only 的包。未声明时兼容既有作品。此标记约束引擎命令，不能防止手工复制或第三方托管，私有作品始终放在独立目录。

## 扩展边界

开启 reader-events 后，阅读器在 window 上发出 ibe:page 与 ibe:leave。前者的 detail 含 version、book、node、time、review、mode、visible 与 changes，后者含 book、node。用于按节点查找作品自有的文字演出、场景与环境音配置。音频由宿主在用户允许后启动，离页时回收。回顾、资料可见范围变化和 React 重挂载都可能重发，监听器须可重复调用。事件只用于显示，不能据此重复发奖。规则结算仍由 core 完成。内容清单不执行脚本。

开启 diagnostics 后，在“关于本书”可导出当前规则判定与最近一次异常。包含未读编号和当前变量，文件只保存在本机。检查错误时先记录作品版本、节点、来源、条件与最后变更，再决定修正底稿、导入器还是引擎。

## 可选的 reading.json

在作品目录内编写 `reading.json`。编译后数据放入 `manifest.extensions.reading`，沿用 Book Format 1.0。两部分都可单独使用。以下片段中的章节、词条、音频均需替换为作品中真实存在的标识与文件。

```json
{
  "relations": [
    {
      "left": "porter",
      "right": "driver",
      "since": "1932-06",
      "node": "lobby",
      "kind": "协作",
      "note": "两人在站台上共同接管行李。"
    }
  ],
  "tour": {
    "title": "夜班车",
    "acts": [
      { "title": "候车", "nodes": ["lobby", "platform"], "pace": "quiet", "sound": "assets/platform.wav" },
      { "title": "出发", "nodes": ["train"], "pace": "urgent" }
    ]
  }
}
```

- 启用 `relationships` 后，关系按日期和两端词条的可见性过滤。日期支持年、年月、年月日。每条记录描述当时的一次关系或行动，不代表永久状态。已读出处可回顾。人物与事件词条的 `nodes` 用于已读筛选，正文还会匹配当前可见的名称和别名。完整资料开关会提前显示后期词条。
- 加入 `tour` 后，封面可进入 `?book=作品编号&tour=1`。每幕提供标题与有序章节列表，章节不能重复。相邻章节须有实际路径，导读只在可选按钮上标记下一步，不执行动作或填写谜题。结构校验不能证明资源和条件满足，作品须从起点用真实选项回放至结尾。
- 可选的 `pace` 为 measured、urgent 或 quiet，控制标题与开篇段落出现的节奏。可选的 `sound` 引用作品 assets 下的 wav、mp3 或 ogg，须启用 audio。点击声音按钮后才读取循环音轨。跨曲目淡入淡出，朗读时降低音量。回顾、离开导读或离开曲目覆盖区域时淡出。
- `/reading` 导出 readingSchema、reading、cueFor 及类型，`/knowledge` 的 connections 接受可见词条、当前时间和完整资料开关。导读使用独立自动存档、手动槽与笔记，阅读设置共享。无此文件的作品沿用原有阅读和关系界面。

## 合并前验证

运行 `npm test`、`npm run lint`、`npm run build`。然后在实际作品仓库执行导入、路线检查、存档与浏览器回归，最后检查公开构建的目录和内容。发布须单独操作。
