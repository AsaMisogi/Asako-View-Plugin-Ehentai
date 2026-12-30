# 开发与发布 ASV-Hentai

[使用指南](README.md) · [Asako View 扩展开发文档](https://github.com/AsaMisogi/Asako-View/blob/main/docs/PLUGINS.md)

本插件使用 Asako View API 2，运行文件位于仓库根目录，不需要构建前端。只测试本地界面时，可在「本地插件」导入插件 ZIP。请用独立测试配置，避免影响日常使用的书架和账号。

## 从哪里改

| 功能 | 文件 |
| --- | --- |
| 市场信息、EH 图标、原生动作和网络请求 | `plugin.toml`、`eh.svg`、`main.rhai` |
| 界面入口、主题、导航与账号 | `index.html`、`boot.js`、`app.js`、`ui.js`、`style.css` |
| 语言选择、书库文案、错误提示、离线标签释义 | `i18n.js`、`messages.js`、`errors.js`、`tags.js` |
| 站点解析、书架、预览缓存和下载 | `site.js`、`library.js` |
| 搜索、收藏排序、屏蔽规则 | `search.js`、`favorites.js`、`rules.js` 及相应样式 |
| 阅读器、预读、滚动和键盘 | `reader.js`、`reader.css` |

- **翻译**：中文原文为键，译文按英文、日文排列。搜索、收藏、阅读器等模块就近维护自己的词条。动态值用 `{0}`、`{1}` 占位。不翻译书名、用户输入或文件路径。中文界面只在显示标签时调用 `tagChinese` 附加释义，专名和未知标签保持原样。查询、收藏、屏蔽、关注和投票都使用站点原始值，不把译文写回或上传。
- **登录**：`web_login` 只返回登录动作，不在处理器内提前清空会话，否则宿主提交时会报 `stale_session`。成功后用 `status` 复读状态，不向页面回传登录 Cookie。账号变更时停止旧请求并清除旧会话引用。
- **收藏**：宿主支持 `capture_session` 时，按站点和账号隔离收藏排序偏好，含重定向响应。只从同源会话读取允许的字段。临时 Cookie 和未声明此能力的宿主不走捕获逻辑。不要向图片节点转发论坛凭据。站点表单只有一个 `favcat`，不能为多选循环提交。回读确认后，才按会员、站点与画廊保存本机附加分组和书目摘要；不保存备注，不用本机分组推断云端状态。
- **视图联动**：只在 `init.capabilities.view_controls` 为真时启用。以 `view_bars` 发送当前标签的目标状态，接收 `context.barsCollapsed` 时不要回发。只有专用图标可以对根元素调用 `requestFullscreen()`，`fullscreenchange` 通知宿主 `view_fullscreen` 核对。宿主的 `exit_fullscreen` 与角落的退出键只能退出。F10 的 `immersive` 和整窗全屏都不能切换工具栏。

## 离线测试

Windows 下把 Asako View 1.11.0 源码放在同级的 `Asako-View` 目录（用于编译测试宿主，不是插件最低运行版本）。需要 Edge、Node.js 22、Python 3.11+、与宿主匹配的 Rust 工具链及本机已缓存的依赖。以下命令在插件根目录运行：

```powershell
npm install --prefix .work --no-audit --no-fund jsdom@26 playwright-core@1.54.2
python tests/host.py
node --test tests/*.test.mjs
python pack.py --check
# 有上个版本的 ZIP 时，同时检查本地升级和切换到市场来源：
python pack.py --check --upgrade-from ASV-Hentai-1.7.0.zip
```

测试在 `.work` 中编译宿主插件运行时和安装、路径、市场校验逻辑，使用临时目录和合成数据。覆盖安装、取消登录、保存与恢复会话、退出、目录直存、缓存迁移、原生图集和阅读交互。系统目录选择、资源管理器和在线响应由测试替身提供。真实网页登录与站点权限需另行手动验证。

Edge 用例验证插件端的工具栏消息、全屏和跨路由行为；检查窗口边界必须用提供 `view_controls` 的主程序。在单窗格中从书库进入全屏，依次打开详情和阅读器，检查四边没有宿主栏；按 F11 后直接用方向键翻页，按 Esc 确认还原窗口。原生提示要在有可见 WebView2 的页面悬停测试。

界面测试会把三语演示图保存到 `.work/demo-*.png`。更新指南时只挑选已检查的演示图放入 `docs/images/`，并在三份指南中标明虚构数据。不要提交个人记录、凭据、`.work` 或本地 ZIP。

## 打包与市场收录

1. 保持 `plugin.toml` 的 `id` 不变，递增 `version`，同步设置中的版本文案。新增运行文件和说明图时更新 `pack.py` 白名单。
2. 运行 `python pack.py` 生成可直接导入的 ZIP。发布前按上面的步骤加 `--check`，检查本地包和模拟 GitHub 单层目录包。市场限制为压缩前、后分别不超过 16 MiB，最多 512 项。
3. 在默认分支根目录提交清单和可直接运行的文件。仓库公开后可在「插件市场 → 识别仓库」输入 `AsaMisogi/Asako-View-Plugin-Ehentai`。
4. 在 GitHub 仓库 **About → Topics** 中添加 [asakoview-plugin](https://github.com/topics/asakoview-plugin)。公开主题页收录后，在市场点「探索发现」并搜索 `ASV-Hentai`。私有仓库不会进入公开搜索。
