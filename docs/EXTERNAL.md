# 从作品问题开始开发 · 0.3.0

新行为先在独立作品仓库给出可复现路线和预期状态。只有跨作品成立的部分进入引擎。用小型原创样例在本仓库复现，再回到完整作品复测。通用仓库持续运行三部示例、作者工具与导出隔离测试。不要将外部底稿、图像或特定历史规则放进这里。

## 两个项目如何连接

使用 Node 24。在本仓库运行 `npm ci`。相邻的作品仓库通过 `file:../interactive-book-engine` 引用本地工作副本，也可以使用指向引擎检出的其他相对路径。两边独立安装，作品版本由作者管理。当前包以 Node 的 TypeScript 支持直接运行源文件。编译工具和 Vite 来自引擎本地安装，暂不发布 npm 包。

作品目录沿用 [Book Format 1.0](FORMAT.md)，主清单加以下配置。存档写入 v2，可按声明读取 v1。作品版次变化时在 rules/index.json 中声明迁移路径。

```json
{
  "extensions": {
    "engine-version": "0.3.0",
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

## 合并前验证

运行 `npm test`、`npm run lint`、`npm run build`。然后在实际作品仓库执行导入、路线检查、存档与浏览器回归，最后检查公开构建的目录和内容。发布须单独操作。
