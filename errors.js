import { translator } from './i18n.js';

// Rhai 的异常原文也是登录、换线和配额处理的判断依据。先剥离解释器前后缀，
// 业务分支只看 errorReason；最后展示时才按当前语言解释，已存下载错误也能切换。
export function errorReason(error) {
  const message = typeof error === 'string' ? error : error?.message;
  return String(message || '').split('\n')[0].replace(/^Runtime error: /, '').split(' (line ')[0].trim();
}

const messages = {
  '请求较多，请稍后再试': ['Too many requests. Try again shortly.', 'リクエストが集中しています。少し待ってから再試行してください。'],
  '切回扩展后请重试': ['Return to the plugin and try again.', '拡張機能のタブに戻ってから再試行してください。'],
  '已取消': ['Canceled', 'キャンセルしました'],
  '连接超时，请检查网络设置': ['Connection timed out. Check your network settings.', '接続がタイムアウトしました。ネットワーク設定を確認してください。'],
  '操作没有完成': ['The action could not be completed.', '操作を完了できませんでした。'],
  '站点返回 HTTP {0}': ['The site returned HTTP {0}.', 'サイトから HTTP {0} が返されました。'],
  '第 {0} 页未缓存，请补全下载或在线阅读': ['Page {0} is missing. Download missing pages or read online.', '{0} ページ目がありません。不足分をダウンロードするか、オンラインでお読みください。'],
  '第 {0} 页的地址找不到，请重新载入画廊。': ['Page {0} has no link. Reload the gallery.', '{0} ページ目のリンクが見つかりません。ギャラリーを再読み込みしてください。'],
  '站点拒绝了操作：{0}': ['Request rejected by the site: {0}', 'サイトに操作を拒否されました：{0}'],
  '请检查会话': ['Check your sign-in status.', 'ログイン状態を確認してください。'],

  // 宿主 SDK、网络及会话存储返回的常见故障，未知的系统错误保留原文。
  '扩展尚未就绪，请稍后再试': ['The plugin is still starting. Try again shortly.', 'プラグインの起動が完了するまでお待ちください。'],
  '宿主不支持此操作，请更新 AsakoView': ['Update AsakoView to use this feature.', 'この機能を使うには AsakoView を更新してください。'],
  '读取时文件发生变化，请重试': ['The file changed while it was being read. Try again.', '読み込み中にファイルが変更されました。もう一度お試しください。'],
  '读取图片失败，请重试': ['Could not load the image. Try again.', '画像を読み込めません。もう一度お試しください。'],
  'HTTPS 响应读取失败': ['Could not read the HTTPS response.', 'HTTPS の応答を読み取れませんでした。'],
  'HTTPS 请求超时': ['The HTTPS request timed out.', 'HTTPS リクエストがタイムアウトしました。'],
  'HTTPS 请求失败，请检查地址、网络或证书': ['HTTPS request failed. Check the address, network, and certificate.', 'HTTPS リクエストに失敗しました。アドレス、接続、証明書を確認してください。'],
  'HTTPS 地址无效': ['Invalid HTTPS URL.', 'HTTPS アドレスが無効です。'],
  'proxy 应为 direct 或无凭据的 HTTP(S) 代理地址': ['Use a direct connection or an HTTP(S) proxy URL without credentials.', '直接接続するか、認証情報を含まない HTTP(S) プロキシの URL を指定してください。'],
  '登录窗口无法应用默认代理': ['The sign-in window cannot use the default proxy.', 'ログインウィンドウで既定のプロキシを使用できません。'],
  '脚本已取消': ['Operation canceled.', '操作をキャンセルしました。'],
  '响应超过 {0} 字节': ['Response exceeds {0} bytes.', '応答が {0} バイトを超えています。'],
  '响应不完整': ['The response was incomplete.', '応答の一部が欠けています。'],
  '响应不是 UTF-8 文本': ['Expected a UTF-8 response.', '応答が UTF-8 形式ではありません。'],
  '下载目标已存在': ['A file already exists at the destination.', '保存先に同名のファイルがすでにあります。'],
  '无效的下载路径': ['Invalid download path.', '保存先のパスが無効です。'],
  '下载失败，请检查网络或目标路径': ['Download failed. Check the connection and destination folder.', 'ダウンロードに失敗しました。ネットワーク接続と保存先を確認してください。'],
  '会话无法解密或数据损坏，请用 https_session_clear 清除后重新登录': ['Could not read the saved session. Clear the local session and sign in again.', '保存されたセッションを読み取れません。ローカルセッションを削除して再ログインしてください。'],
  '无法保存会话': ['Could not save the session.', 'セッションを保存できませんでした。'],
  'Windows 无法加密会话': ['Windows could not encrypt the session.', 'Windows でセッションを暗号化できませんでした。'],
  '每个插件最多使用 32 个会话': ['The limit of 32 sessions per plugin has been reached.', 'プラグインごとのセッション上限（32 件）に達しました。'],

  // 画廊、收藏和站点交互（site.js）。
  '不支持的站点': ['Unsupported site.', 'このサイトには対応していません。'],
  '画廊编号或链接有误': ['Invalid gallery ID or link.', 'ギャラリーの ID またはリンクが正しくありません。'],
  '论坛要求 Cloudflare 验证，插件无法读取昵称。': ['The forum requires Cloudflare verification, so the plugin cannot read your display name.', 'フォーラムで Cloudflare 認証が必要なため、表示名を取得できません。'],
  'E-Hentai 要求重新登录，请更新会话后再检查': ['E-Hentai requires sign-in. Sign in again and retry.', 'E-Hentai で再ログインが必要です。ログインし直して再度確認してください。'],
  '主站返回的页面没有 Image Limits，请在 E-Hentai 的 My Home 确认登录状态。': ['This page has no Image Limits section. Check your sign-in status under My Home on E-Hentai.', 'このページには Image Limits がありません。E-Hentai の My Home でログイン状態を確認してください。'],
  '论坛资料页中未找到这个会员的名称。': ['No name was found for this member on the forum profile page.', 'フォーラムのプロフィールにこの会員の名前が見つかりません。'],
  '请求未完成，请重试或检查扩展版本。': ['The request failed. Retry or check the plugin version.', 'リクエストに失敗しました。再試行するか、プラグインのバージョンをご確認ください。'],
  '站点返回空页面，请检查登录状态和站点访问权限': ['The site returned an empty page. Check your sign-in status and access permissions.', '空のページが返されました。ログイン状態と閲覧権限を確認してください。'],
  '站点已限制当前网络的访问，请稍后再试': ['The site is limiting access from this network. Try again later.', 'このネットワークからのアクセスが制限されています。しばらくしてから再試行してください。'],
  '图片额度已用完，请稍后再试': ['Image quota reached. Try again later.', '画像の閲覧上限に達しました。しばらくしてから再試行してください。'],
  '站点要求浏览器验证，请在系统浏览器中检查访问状态': ['The site requires browser verification. Check access in your default browser.', 'ブラウザーでの認証が必要です。既定のブラウザーでアクセスできるか確認してください。'],
  '请先登录，或更新已过期的会话': ['Sign in or renew your expired session.', 'ログインしてください。セッションの期限が切れた場合は再ログインしてください。'],
  '此功能需要登录，请在账号设置中检查会话': ['Sign-in required. Check your session in account settings.', 'ログインが必要です。アカウント設定でログイン状態を確認してください。'],
  '画廊不可用，可能已删除或链接已失效': ['The gallery may have been removed or the link may have expired.', 'ギャラリーが削除されたか、リンクが無効になった可能性があります。'],
  '站点暂时不可用，请稍后重试': ['The site is temporarily unavailable. Try again later.', '現在サイトを利用できません。しばらくしてから再試行してください。'],
  '请选择站点支持的排序方式': ['Choose a sort order supported by the site.', 'サイトが対応している並び順を選択してください。'],
  '未知书架': ['Unknown library section.', '不明なセクションです。'],
  '翻页地址不属于当前列表，请刷新': ['This page link is for a different list. Refresh the list.', '別の一覧のページが指定されました。一覧を更新してください。'],
  '最少页数不能高于最多页数': ['The minimum page count cannot exceed the maximum.', '最小ページ数は最大ページ数以下にしてください。'],
  '没有识别到画廊列表，请检查站点权限或更新插件': ['Could not read the gallery list. Check access or update the plugin.', 'ギャラリー一覧を読み取れません。閲覧権限を確認するか、プラグインを更新してください。'],
  '站点需要确认内容提示，请先在浏览器中检查账号偏好': ['The site requires confirmation. Check your account preferences in a browser.', 'サイトでの確認が必要です。ブラウザーでアカウント設定を確認してください。'],
  '无法读取详情，请确认画廊仍可访问': ['Could not load details. Check whether you still have access to the gallery.', '詳細を読み込めません。このギャラリーを引き続き閲覧できるか確認してください。'],
  '缺少书页索引，请检查画廊访问权限或重试': ['Page index missing. Check gallery access and try again.', 'ページ一覧が見つかりません。閲覧権限を確認して再試行してください。'],
  '站点没有返回预期数据，请检查登录和网络状态': ['Unexpected response. Check your sign-in status and network connection.', '予期しない応答です。ログイン状態とネットワーク接続を確認してください。'],
  '无法读取关注标签，请检查登录状态': ['Could not load watched tags. Check your sign-in status.', 'ウォッチタグを取得できません。ログイン状態を確認してください。'],
  '预览页码有误': ['Invalid preview page number.', 'プレビューのページ番号が正しくありません。'],
  '无法读取收藏夹，请先登录': ['Could not load favorites. Sign in first.', 'お気に入りを読み込めません。ログインしてください。'],
  '请选择收藏夹': ['Choose a favorites folder.', 'お気に入りフォルダーを選択してください。'],
  '站点未确认修改，请刷新收藏夹并检查登录状态': ['The site did not confirm the change. Refresh Favorites and check your sign-in status.', '変更を確認できません。お気に入りを更新し、ログイン状態を確認してください。'],
  '未能取得画廊元数据': ['Could not load gallery information.', 'ギャラリー情報を取得できませんでした。'],
  '评分应为半星到五星': ['Choose a rating from 0.5 to 5 stars.', '評価は星 0.5～5 の範囲で指定してください。'],
  '评分结果未知，请刷新详情确认': ['Rating not confirmed. Refresh the gallery details to check.', '評価の反映を確認できません。詳細ページを更新してください。'],
  '评论编号有误': ['Invalid comment ID.', 'コメント ID が正しくありません。'],
  '未收到投票结果': ['No vote result received.', '投票結果を取得できませんでした。'],
  '评论至少要写 3 个字': ['Enter at least 3 characters.', 'コメントは 3 文字以上で入力してください。'],
  '未收到发布确认，请刷新评论区查看': ['Post not confirmed. Refresh the comments to check.', '投稿を確認できません。コメント欄を更新してください。'],
  '站点未提供访问统计': ['The site did not provide viewing statistics.', '閲覧統計を取得できませんでした。'],
  '无法读取磁力列表': ['Could not load magnet links.', 'マグネットリンクを読み込めません。'],
  '默认标签组已满，请先移除部分标签': ['The default tag set is full. Remove some tags first.', '既定のタグセットがいっぱいです。いくつかタグを削除してください。'],
  '未确认标签状态，请检查默认标签组是否已有同名标签': ['Tag change not confirmed. Check the default tag set for a duplicate.', '変更を確認できません。既定のタグセットに同じタグがないか確認してください。'],
  '标签编号有误': ['Invalid tag ID.', 'タグ ID が正しくありません。'],
  '未能移除该标签': ['Could not remove this tag.', 'タグを削除できませんでした。'],

  // 缓存、任务和离线读取（library.js）。
  '登录账号已改变，请重新打开页面。': ['The signed-in account changed. Reopen this page.', 'ログイン中のアカウントが変わりました。このページを開き直してください。'],
  '请先关闭旧版扩展标签页再管理封面缓存。': ['Close tabs running an older version of the plugin before managing the cover cache.', '表紙キャッシュを管理する前に、旧版プラグインのタブを閉じてください。'],
  '缩略图不完整': ['Incomplete thumbnail.', 'サムネイルのデータが不完全です。'],
  '下载任务已移除': ['This download was removed.', 'このダウンロードは削除されました。'],
  '任务已更改': ['This task has changed.', 'タスクが変更されました。'],
  '未能确认本书的下载位置，请重试。': ['Could not confirm the download location. Try again.', '保存先を確認できません。もう一度お試しください。'],
  '找不到本书的下载目录，请检查磁盘连接。': ['Download folder not found. Check that the drive is connected.', 'ダウンロードフォルダーが見つかりません。ドライブの接続を確認してください。'],
  '离线文件缺失或损坏，请到下载管理补全。': ['Offline files are missing or damaged. Repair this book in Downloads.', 'オフラインファイルが見つからないか、破損しています。「ダウンロード」で不足ページを補完してください。'],
  '未读到图片，请重试。': ['Could not read the image. Try again.', '画像を読み込めません。もう一度お試しください。'],
  '缓存不完整，请重新下载。': ['Incomplete cache. Download the image again.', 'キャッシュが不完全です。画像を再ダウンロードしてください。'],
  '任务已删除': ['Task deleted.', 'タスクを削除しました。'],

  // 原生脚本：账号、网络与本机目录（main.rhai）。
  'Cookie 格式不正确': ['Invalid cookie format.', 'Cookie の形式が正しくありません。'],
  'Cookie 含无效字符，请逐项检查': ['Invalid characters in cookies. Check each entry.', 'Cookie に使用できない文字が含まれています。各項目を確認してください。'],
  '登录需要有效的 ipb_member_id 和 ipb_pass_hash': ['Sign-in requires valid ipb_member_id and ipb_pass_hash values.', 'ログインには有効な ipb_member_id と ipb_pass_hash が必要です。'],
  '请填写登录 Cookie；不要粘贴密码': ['Enter sign-in cookies, not your password.', 'パスワードではなく、ログイン用の Cookie を入力してください。'],
  '请先登录，或同时填写两个 ipb 登录字段': ['Sign in first or enter both ipb login fields.', '先にログインするか、ipb のログイン項目を両方入力してください。'],
  '登录账号已改变，请重新打开扩展': ['The signed-in account changed. Reopen the plugin.', 'ログイン中のアカウントが変わりました。プラグインを開き直してください。'],
  '请先退出已登录的账号，再切换登录': ['Sign out before switching accounts.', 'アカウントを切り替えるには、先にログアウトしてください。'],
  '登录过于频繁，请稍后重试': ['Too many sign-in attempts. Try again later.', 'ログインの試行回数が多すぎます。しばらくしてから再試行してください。'],
  '论坛要求网页验证，请在官方登录页完成验证。': ['The forum requires verification. Complete it on the official sign-in page.', 'フォーラムで認証が必要です。公式のログインページで認証を完了してください。'],
  '论坛用户名或密码错误，请检查后再试': ['Incorrect forum username or password. Check both and try again.', 'フォーラムのユーザー名またはパスワードが違います。入力内容を確認してください。'],
  '论坛未确认登录，请检查用户名和密码': ['The forum did not confirm sign-in. Check your username and password.', 'ログインを確認できません。フォーラムのユーザー名とパスワードを確認してください。'],
  '请填写论坛用户名和密码': ['Enter your forum username and password.', 'フォーラムのユーザー名とパスワードを入力してください。'],
  '需要有效的 HTTPS 地址': ['A valid HTTPS URL is required.', '有効な HTTPS アドレスが必要です。'],
  '缺少站点路径': ['The URL is missing a path.', 'URL にパスがありません。'],
  '站点或端口不受支持': ['Unsupported site or port.', 'このサイトまたはポートには対応していません。'],
  '不是受支持的画廊站点': ['Unsupported gallery site.', 'このギャラリーサイトには対応していません。'],
  '不支持这个站点接口': ['Unsupported site endpoint.', 'このサイトのリクエスト先には対応していません。'],
  '站点拒绝访问，请检查登录或网页验证状态': ['Access denied. Check your sign-in or browser verification status.', 'アクセスが拒否されました。ログイン状態とブラウザーでの認証状況を確認してください。'],
  '内容已移除、不可见或链接失效': ['The content is unavailable, removed, or linked incorrectly.', 'コンテンツが削除されたか、非公開になったか、リンクが無効です。'],
  '访问过于频繁，请稍后重试': ['Too many requests. Try again later.', 'リクエスト回数が上限に達しました。しばらくしてから再試行してください。'],
  '图片配额已用完，请等待站点恢复': ['Image quota reached. Wait for it to reset.', '画像の閲覧上限に達しました。上限がリセットされるまでお待ちください。'],
  'API 参数不正确': ['Invalid API parameters.', 'API のパラメーターが正しくありません。'],
  '每次只能查询 1–25 本画廊': ['Request 1 to 25 galleries at a time.', '一度に取得できるギャラリーは 1～25 件です。'],
  '无效的画廊标识': ['Invalid gallery ID.', 'ギャラリー ID が正しくありません。'],
  '请先登录': ['Sign in first.', '先にログインしてください。'],
  '不支持此项 API 操作': ['Unsupported API action.', 'この API 操作には対応していません。'],
  '站点未提供操作授权，请确认登录并刷新画廊': ['The site did not authorize this action. Check your sign-in status and refresh the gallery.', 'サイトの操作権限を確認できません。ログイン状態を確認してギャラリーを更新してください。'],
  '站点页面不完整，请刷新': ['Incomplete page. Refresh and try again.', 'ページの一部を読み込めませんでした。更新してください。'],
  '站点返回异常，请重新登录或更新扩展': ['Unexpected response. Sign in again or update the plugin.', '予期しない応答です。再ログインするか、プラグインを更新してください。'],
  '无效的收藏排序': ['Invalid favorites sort order.', 'お気に入りの並び順が正しくありません。'],
  '页面来源与本站不符': ['The page is from a different site.', 'ページの参照元が現在のサイトと異なります。'],
  'API 授权失败，请刷新后再试': ['API authorization failed. Refresh and try again.', 'API 認証に失敗しました。更新してから再試行してください。'],
  '此地址不支持 JSON 请求': ['This address does not accept JSON requests.', 'このアドレスでは JSON リクエストを受け付けていません。'],
  '不支持此表单': ['Unsupported form.', 'このフォームには対応していません。'],
  '站点要求重新提交，请刷新确认': ['The site requested a resubmission. Refresh to check the result first.', 'サイトが再送信を要求しています。先に更新して結果を確認してください。'],
  'ExHentai 未确认访问权限': ['Could not confirm access to ExHentai.', 'ExHentai の閲覧権限を確認できませんでした。'],
  '站点要求跳转，请在浏览器确认登录': ['The site redirected this request. Check your sign-in status in a browser.', 'サイトから転送されました。ブラウザーでログイン状態を確認してください。'],
  '收藏排序跳转异常，请刷新确认': ['Unexpected redirect while sorting favorites. Refresh to check the order.', 'お気に入りの並べ替え中に予期しない転送が発生しました。更新して確認してください。'],
  '站点跳转次数过多': ['Too many site redirects.', 'サイトのリダイレクト回数が上限を超えました。'],
  '请将站点的多页查看器切回默认模式': ['Switch from the site\'s multi-page viewer to the default viewer.', 'サイトの複数ページビューアを通常のビューアに戻してください。'],
  '站点要求浏览器验证，请检查登录': ['Browser verification required. Check your sign-in status.', 'ブラウザーでの認証が必要です。ログイン状態を確認してください。'],
  '未找到书页，请刷新画廊或检查登录': ['Page not found. Refresh the gallery or check your sign-in status.', 'ページが見つかりません。ギャラリーを更新するか、ログイン状態を確認してください。'],
  '图片不属于允许的图源': ['The image source is not allowed.', '許可されていない画像配信元です。'],
  '缺少书页链接，请刷新画廊': ['Page link missing. Refresh the gallery.', 'ページへのリンクがありません。ギャラリーを更新してください。'],
  '书页链接与画廊或页码不符': ['The link does not match this gallery or page number.', 'リンクがギャラリーまたはページ番号と一致しません。'],
  '原图站点与画廊不符': ['The original image is hosted on the wrong site.', '原寸画像のサイトがギャラリーと一致しません。'],
  '原图重定向无效': ['Invalid redirect for the original image.', '原寸画像の転送先が無効です。'],
  '图片重定向次数过多，请刷新后重试': ['Too many image redirects. Refresh and try again.', '画像の転送回数が上限を超えました。更新して再試行してください。'],
  '页码对应的文件已存在，请检查文件后再下载': ['A file for this page already exists. Check it before downloading again.', 'このページのファイルはすでに存在します。確認してからダウンロードしてください。'],
  '站点未返回有效图片，请移走该页异常文件再重试': ['Invalid image received. Move the affected file out of the folder and try again.', '正しい画像が返されませんでした。該当ページのファイルを別の場所に移して再試行してください。'],
  '站点未返回有效图片，请检查配额或重试': ['Invalid image received. Check your image quota or try again.', '正しい画像が返されませんでした。残りの閲覧枠を確認するか、もう一度お試しください。'],
  '无效的缩略图请求': ['Invalid thumbnail request.', 'サムネイルのリクエストが正しくありません。'],
  '缩略图过大': ['Thumbnail too large.', 'サムネイルのサイズが大きすぎます。'],
  '站点未返回有效缩略图': ['Invalid thumbnail received.', '正しいサムネイルが返されませんでした。'],
  '缺少保留列表': ['Missing list of files to keep.', '保持するファイルの一覧がありません。'],
  '保留列表含无效书目': ['The list of files to keep contains an invalid entry.', '保持対象に無効な項目が含まれています。'],
  '缓存清理批次过大': ['Too many cache entries selected for removal.', '一度に削除するキャッシュ項目が多すぎます。'],
  '缓存条目无效': ['Invalid cache entry.', 'キャッシュ項目が無効です。'],
  '临时 Cookie 或优先原图请分段打开': ['Open in sections when using temporary cookies or original images.', '一時 Cookie の使用時や原寸画像を優先する場合は、分割して開いてください。'],
  '缺少书页索引，请刷新画廊': ['Page index missing. Refresh the gallery.', 'ページ一覧がありません。ギャラリーを更新してください。'],
  '书页索引与图集不符': ['The page index does not match this gallery.', 'ページ一覧がギャラリーと一致しません。'],
  '请选择本机磁盘中的文件夹': ['Choose a folder on a local drive.', 'ローカルドライブのフォルダーを選択してください。'],
  '文件夹路径无效，请重新选择': ['Invalid folder path. Choose another folder.', 'フォルダーのパスが正しくありません。選び直してください。'],
  '下载位置记录丢失，请检查本机数据': ['The download location record is missing. Check your local data.', '保存先の記録がありません。ローカルデータを確認してください。'],
  '下载位置记录损坏': ['The download location record is damaged.', '保存先の記録が破損しています。'],
  '找不到原下载文件夹或目录标识不符，请连接原磁盘并确认书目位置': ['The original download folder could not be verified. Connect the original drive and check the folder.', '元の保存先を確認できません。元のドライブを接続してフォルダーの場所を確認してください。'],
  '本书上次移动未完成，请重试移动或继续下载': ['This book was only partially moved. Retry the move or resume the download.', '作品の移動が完了していません。移動をやり直すか、ダウンロードを再開してください。'],
  '文件夹不存在，请先下载或重新选择位置': ['Folder not found. Download first or select another location.', 'フォルダーが見つかりません。先にダウンロードするか、別の保存先を選択してください。'],
  '无法访问下载文件夹': ['Cannot access the download folder.', 'ダウンロードフォルダーにアクセスできません。'],
  '无法启动资源管理器，请复制路径后手动打开': ['Could not open File Explorer. Copy the path and open it manually.', 'エクスプローラーを開けません。パスをコピーして手動で開いてください。'],
  '目录过长，请选择更短的本机路径': ['The path is too long. Choose a shorter local path.', 'パスが長すぎます。より短いローカルパスを選択してください。'],
  '请选择本机磁盘或移动硬盘中的普通文件夹，不支持网络路径或目录链接': ['Choose a folder on a local or removable drive. Network paths and linked folders are not supported.', 'ローカルまたは外付けドライブの通常のフォルダーを選択してください。ネットワークパスやリンク先は使えません。'],
  '请选择插件私有数据目录以外的位置': ['Choose a location outside the plugin\'s private data folder.', 'プラグイン専用のデータフォルダー以外の場所を選択してください。'],
  '旧版副本的路径或内容不一致，请选择旧副本的上级目录并核对文件。原件已保留。': ['The old copy differs in location or content. Select its parent folder and check the files. The originals are intact.', '旧版のコピーと場所または内容が一致しません。コピーの親フォルダーを選択してファイルを確認してください。元のファイルは保持されています。'],
  '下载路径过长，请选择更短的目录': ['The download path is too long. Choose a shorter path.', '保存先のパスが長すぎます。より短いパスを選択してください。'],
  '下载位置已更改，请重新检查书目目录': ['The download location changed. Check the gallery folder.', '保存先が変更されました。作品のフォルダーを確認してください。'],
  '目标文件冲突，原页已保留，请核对文件并重试': ['File conflict at the destination. The original page was kept. Check the files and try again.', '保存先でファイルが競合しています。元のページは保持されています。ファイルを確認して再試行してください。'],
  '无法完成文件夹操作，请检查写入权限、磁盘空间和 Windows PowerShell 可用性': ['Folder operation failed. Check write access, free space, and Windows PowerShell availability.', 'フォルダーの操作に失敗しました。書き込み権限、空き容量、Windows PowerShell が使えるかを確認してください。'],
  '本书已确定下载位置，不能重复选择': ['This gallery already has a download location.', 'この作品の保存先はすでに決まっています。'],
  '本书已在其他窗口开始下载': ['Another window has started downloading this gallery.', '別のウィンドウでこの作品のダウンロードを開始しています。'],
  '请检查书目页数': ['Check the gallery\'s page count.', '作品のページ数を確認してください。'],
  '请先选择下载目录，再移动已有任务': ['Choose a download folder before moving this book.', '移動する前にダウンロードフォルダーを選択してください。'],
  '未能确认本书的下载目录，请重试': ['Could not confirm the download folder. Try again.', '保存先フォルダーを確認できません。もう一度お試しください。'],
  '请检查原生图集页码范围': ['Check the page range for the Asako viewer.', 'Asako ビューアで開くページ範囲を確認してください。'],
  '无效的图集标识': ['Invalid image collection ID.', '画像セットの ID が正しくありません。'],
  '离线阅读只能打开本机整本图片': ['Offline reading requires a complete local download.', 'オフラインで読むには、全ページをダウンロードしてください。'],
  '自选目录中的未完成下载请用分段看图': ['Open incomplete downloads in custom folders in sections.', '指定フォルダーへのダウンロードが完了するまでは、分割して開いてください。'],
  '在线原生图集请每次最多打开 10 页': ['Open up to 10 online pages at a time in Asako.', 'Asako で一度に開けるオンライン画像は 10 ページまでです。'],
  '无效的扩展请求': ['Invalid plugin request.', 'プラグインのリクエストが無効です。'],
  '复制内容无效': ['Invalid clipboard content.', 'コピーする内容が無効です。'],
  '无法访问插件数据目录': ['Cannot access the plugin data folder.', 'プラグインのデータフォルダーにアクセスできません。'],
  '资源标识无效': ['Invalid resource ID.', 'リソース ID が正しくありません。'],
  '页码应在 1 到 10000 之间': ['Enter a page number from 1 to 10,000.', 'ページ番号は 1～10,000 の範囲で指定してください。'],
  '无效的图片读取位置': ['Invalid image read offset.', '画像の読み取り位置が正しくありません。'],
  '不支持这个操作': ['Unsupported action.', 'この操作には対応していません。'],
};
const t = translator(messages);
const sdk = {
  busy: '请求较多，请稍后再试',
  inactive: '切回扩展后请重试',
  cancelled: '已取消',
  Timeout: '连接超时，请检查网络设置',
  not_ready: '扩展尚未就绪，请稍后再试',
  unsupported: '宿主不支持此操作，请更新 AsakoView',
  file_changed: '读取时文件发生变化，请重试',
  read_failed: '读取图片失败，请重试',
  invalid_asset: '资源标识无效',
  invalid_offset: '无效的图片读取位置',
  invalid_length: '读取图片失败，请重试',
  invalid_chunk: '读取图片失败，请重试',
};

// 账号面板只展示固定文案和数字状态码。即使底层异常含请求详情，也不原样输出。
export function accountError(error) {
  const reason = errorReason(error);
  if (Object.hasOwn(sdk, reason) || Object.hasOwn(messages, reason) ||
      /^(?:站点返回 HTTP \d{3}|响应超过 \d+ 字节)$/.test(reason))
    return errorText(reason);
  return t('请求未完成，请重试或检查扩展版本。');
}

// 只识别本扩展和 SDK 明确定义的提示。来自网站和系统的自由文本原样保留。
export function errorText(error) {
  const text = errorReason(error);
  if (!text) return t('操作没有完成');
  if (Object.hasOwn(sdk, text)) return t(sdk[text]);
  if (Object.hasOwn(messages, text)) return t(text);
  const http = text.match(/^站点返回 HTTP (\d+)$/);
  if (http) return t('站点返回 HTTP {0}', http[1]);
  const bytes = text.match(/^响应超过 (\d+) 字节$/);
  if (bytes) return t('响应超过 {0} 字节', bytes[1]);
  const page = text.match(/^第 (\d+) (页未缓存，请补全下载或在线阅读|页的地址找不到，请重新载入画廊。)$/);
  if (page) return t('第 {0} ' + page[2], page[1]);
  if (text.startsWith('站点拒绝了操作：')) {
    const detail = text.slice('站点拒绝了操作：'.length);
    return t('站点拒绝了操作：{0}', detail === '请检查会话' ? t(detail) : detail);
  }
  return text;
}
