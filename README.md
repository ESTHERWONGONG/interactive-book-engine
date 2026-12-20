# 互动书架 · Interactive Book Engine

**[在线试读](https://estherwongong.github.io/interactive-book-engine/)**　·　[创作指南](docs/FORMAT.md)　·　[格式规范](schema)

[v0.4 外部作品、演出导读与回归要求](docs/EXTERNAL.md)

这是一个以文字为中心的互动电子书阅读器。用手机或电脑点开下面的书名，选择「开始阅读」。点左上角「我的书架」可以换书。

| 三部原创短篇 | 试读方式 |
| --- | --- |
| [四号站台的回信](https://estherwongong.github.io/interactive-book-engine/?book=platform) | 一座停运七年的车站收到一封信。先去站台看钟，还是先打开值班室？ |
| [借一夜星光](https://estherwongong.github.io/interactive-book-engine/?book=bells) | 替守钟人送回最后一颗星星。试着在岔路口存档，读出三种不同的结局。 |
| [沿河慢慢走](https://estherwongong.github.io/interactive-book-engine/?book=tide) | 三篇沿河散文，可以在目录里切换英文版，也可以划线、写笔记。 |

进度和笔记保存在当前浏览器。清理站点数据前，可以在存档、笔记面板分别导出。首次联网访问并完成缓存后，支持离线阅读。

## 本地运行

使用 Node.js 24 和 npm。在项目目录运行以下命令，然后打开终端显示的本地链接。

```sh
npm ci
npm run dev
```

## 编写自己的书

正文放在 `books/<id>/content/chapters.md`。用 JSON 配置章节、选项、条件、变量和知识条目。只读作品不需要配置互动规则。可从[线性阅读模板](templates/linear)开始，也可以对照[推理作品](books/platform)查看完整的互动示例。

```sh
npm run books -- new my-book "我的第一本书"
npm run books -- validate my-book
npm run books -- preview my-book
```

`npm test` 运行示例作品与创作工具测试。`npm run build` 将书架导出到 `dist/`，`npm run export -- tide` 将单书导出到 `release/tide/`。

本地开发版本为 0.4.0，包含通用引擎、阅读器、创作工具和三部原创示例。项目早期基于 gamesushi 的阅读器实验，公开版只收录独立编写的阅读功能与示例，未收录第三方书稿、插图及原项目的环境音模块。浏览器朗读取决于设备提供的语音。[第三方依赖声明](THIRD_PARTY_NOTICES.md)
