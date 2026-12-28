# 网页登录与会话排查

在「登录 → 网页登录」点「打开登录窗口」。核对独立窗口顶部的 `https://forums.e-hentai.org`，在官方页面手动完成验证并登录。在自己的设备上想跨重启登录，请勾选 **Remember me?**。站点发放持久 Cookie 时，宿主会自动加密保存。登录窗口关闭、左下角变为「管理账号」后即可使用。

## 常见情况

| 现象 | 处理 |
| --- | --- |
| 看不到「网页登录」 | 需要 AsakoView 1.4.0+、可用的 WebView2 和已启用的扩展。更新插件后须重新授权，关闭旧标签再开。旧宿主可用账号密码或临时 Cookie。 |
| 账号密码提示「论坛要求网页验证」 | 站点要求交互验证，不要连续重试。切到「网页登录」，在官方窗口完成。 |
| 登录窗口随即关闭，提示「论坛登录页未能打开」 | 如果仍在使用 1.4.0，请先升级到 1.5.1 或更高版本，再检查「设置 → 网络和代理」。 |
| 验证页提示「浏览器扩展或网络配置不兼容」 | 先保持窗口打开，等待页面自行刷新。若提示一直不消失，请检查 WebView2 版本、网络和代理能否正常访问论坛与 challenges.cloudflare.com。 |
| 通过验证但窗口未关闭 | 人机验证和账号登录是两步。确认论坛提示已登录。关闭窗口或等待 5 分钟超时，不会自动重发账号密码。 |
| 登录后无法访问 Ex | 论坛登录和 Ex 权限分开判断。点击「管理账号」检查账号；若已有 Ex 访问权，可在「更新临时 Cookie」补充自己的 igneous，或点「返回 E-Hentai」。 |
| 下次打开变成游客 | 会话型 Cookie 重启后失效；持久 Cookie 到期、被站点撤销或更换 Windows 用户时也需重新登录。若本地会话损坏，可清除本地会话后重试。 |

系统浏览器与独立登录窗不会共享会话。若使用手动 Cookie，内容仅留在当前标签页。**不要把 Cookie、密码、完整请求地址或包含这些内容的截图提交到仓库。**

### 为什么验证页之前会闪退？

论坛的 Cloudflare 验证可能作为 HTTP 403 页面返回。WebView2 对 HTTP 4xx 也可能报告 [IsSuccess=false](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/winrt/microsoft_web_webview2_core/corewebview2navigationcompletedeventargs)。AsakoView 1.4.0（b6eb691）的 web_login.rs 在 NavigationCompleted 收到该标志后会报 navigation_failed 并关闭窗口。扩展只能收到错误码，无法控制独立窗口。

1.5.1 已能保留受信任来源返回的交互验证页，网络或证书错误仍会中止登录。实测验证页短暂显示不兼容提示后，自动刷新进入了论坛的 Log In 表单。[Cloudflare 对嵌入式浏览器的支持有限](https://developers.cloudflare.com/cloudflare-challenges/reference/supported-browsers/)，是否通过验证取决于站点和网络环境。请勿向顶层导航名单添加第三方验证域名。

## 维护与验证

- **入口**：仅在 init.capabilities.web_login 为 true 时显示。app.js 使用 SDK 的 invoke、AbortSignal 和 300000 毫秒超时。登录进行中不可重复提交，用户关窗或退出对话框时不重开。
- **动作**：main.rhai 的 web_login 分支只读检查登录状态，返回唯一动作。允许顶层来源仅 forums.e-hentai.org 与 e-hentai.org，目标为官方 HTTPS 登录表单。不要在此分支调用 https_session_clear：宿主在 handler 启动前取得版本戳，提前清除将导致 stale_session。
- **会话**：宿主在独立 InPrivate 窗口检查指向论坛 index.php 的 ipb_member_id 和 ipb_pass_hash，整批写入本插件的 forum 命名会话；持久项由 Windows DPAPI 加密。WebView2 不向本地页面回传 Cookie。收到成功回执后脚本复读 status，仅传回会员号和状态。系统浏览器、账号密码登录与手动 Cookie 不会自动相互复制。
- **发送范围**：只有受限制的 E / Ex 站点和官方 API 会使用相应账号字段。Ex 专用 igneous 不发送给 E 站；缩略图和 H@H 节点不接收账号凭据。退出会使动态原生图集失效，分段图集需手动关闭。
- **收藏排序**：推荐使用 AsakoView 1.6.0 或更新版本。宿主声明 `init.capabilities.capture_session` 时，使用按账号隔离的站点会话接收收藏页的响应 Cookie，含 302。每次请求只从同源读取允许的偏好字段，再和论坛身份组合；原论坛会话不变。切换排序只使用重定向后的页面，退出时清除该账号的收藏会话。临时 Cookie 与无此标记的旧宿主不启用捕获。
- **离线检查**：参见 [README 测试步骤](README.md#测试)。tests/native.test.mjs 使用真实 1.6.0 会话存储与合成的持久 Cookie，检查预约、取消、提交、进程重启、目录隔离及退出。tests/app.test.mjs 使用宿主 SDK 测试取消、超时、未得到有效凭据、保存失败和登录成功。
- **真机检查**：用单独测试配置登录，检查配额，完全退出程序并重新打开。确认恢复同一账号；访问有权限的站点、翻页并检查收藏。退出后再打开，应恢复游客状态。

参考 JHenTai 的 [论坛表单请求](https://github.com/jiangtian616/JHenTai/blob/a4280350fd6c9726d5c311ae90e3988c38970cb4/lib/src/network/eh_request.dart#L284-L299)和[桌面登录窗口](https://github.com/jiangtian616/JHenTai/blob/a4280350fd6c9726d5c311ae90e3988c38970cb4/lib/src/pages/setting/account/login/login_page_logic.dart#L537-L609)。
