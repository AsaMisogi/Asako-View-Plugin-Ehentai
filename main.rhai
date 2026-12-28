// AsakoView API 2（1.3.2+）。入口全部放在同一 AST：后台会复用它和连接池，
// 但每次调用都有自己的引擎、取消令牌和请求数据。任何会话值都不写日志。
// 页面只指定站点操作 / 画廊标识；绝不接收本机路径、任意请求头或宿主动作。

fn reply(data) { #{ action: "reply", data: data } }

fn allowed(s, chars, limit) {
    if type_of(s) != "string" || s == "" || s.len() > limit { return false; }
    for c in s.to_chars() { if !chars.contains(c) { return false; } }
    true
}

fn digits(s) { allowed(s, "0123456789", 16) }
fn token(s) {
    allowed(s, "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ", 64)
}
fn positive(n) { type_of(n) == "i64" && n >= 1 && n <= 10000 }
fn site(ex) { if ex { "https://exhentai.org" } else { "https://e-hentai.org" } }
fn forum() { "https://forums.e-hentai.org/index.php" }

// ---------------- 账户 ----------------

// 仅读取论坛 Cookie 中登录所需的两个字段，不转发论坛 session_id 等无关数据。
// 从浏览器粘贴的值只用于当前调用；仅给 igneous 时，和宿主保存的论坛登录配合。
fn parse_cookie(raw) {
    if type_of(raw) != "string" || raw.len() > 16384 { throw "Cookie 格式不正确"; }
    let c = #{};
    for part in raw.split(";") {
        let kv = part.split("=", 2);
        let k = kv[0]; k.trim();
        if kv.len() != 2 || !(k in ["ipb_member_id", "ipb_pass_hash", "igneous", "sk", "star", "sp"]) { continue; }
        let v = kv[1]; v.trim();
        if v == "" { continue; }
        if !allowed(v, "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-./=+%~:", 4096) {
            throw "Cookie 含无效字符，请逐项检查";
        }
        c[k] = v;
    }
    // 论坛及 Ex 都可能在失效后留下占位值。识别它们时不能误把本地存在的
    // 过期字段当成登录成功，也不能让可选的 Ex 字段破坏正常的 E 站登录。
    let invalid = ["0", "deleted", "null", "undefined", "mystery"];
    if c.igneous != () && c.igneous.to_lower() in invalid { c.remove("igneous"); }
    if c.ipb_member_id != () || c.ipb_pass_hash != () {
        if !digits(c.ipb_member_id) || c.ipb_member_id.starts_with("0")
            || c.ipb_pass_hash == () || c.ipb_pass_hash.to_lower() in invalid {
            throw "登录需要有效的 ipb_member_id 和 ipb_pass_hash";
        }
    }
    c
}

fn read_account(m) {
    let c = #{};
    if m.cookie != () && m.cookie != "" {
        c = parse_cookie(m.cookie);
        if c.ipb_member_id != () { return c; }
        if c.igneous == () { throw "请填写登录 Cookie；不要粘贴密码"; }
    }
    let saved = #{};
    // 论坛有时会用 0 / deleted 表示登录已过期。这属于游客，不应挡住再次登录；
    // 宿主自身的解密或权限错误仍应上报，不能把它误判成没有登录记录。
    let raw = https_session_cookie("forum", forum());
    try { saved = parse_cookie(raw); } catch { saved = #{}; }
    // 论坛只确认论坛身份，不能替 Ex 授权。Ex 凭据须由用户另外提供。
    saved.remove("igneous");
    if c.igneous != () {
        if saved.ipb_member_id == () { throw "请先登录，或同时填写两个 ipb 登录字段"; }
        saved.igneous = c.igneous;
    }
    saved
}

// 论坛登录由同包标签共享，而页面可能还停留在上个账号的收藏夹。
// 对比本次会话的会员号，不允许排队中的旧操作借新身份发送。
fn account(m) {
    let c = read_account(m);
    if m.member != () && m.member != (c.ipb_member_id ?? "") {
        throw "登录账号已改变，请重新打开扩展";
    }
    c
}

fn status(c) {
    let active = c.ipb_member_id != ();
    #{ loggedIn: active, member: c.ipb_member_id ?? "", ex: active && c.igneous != () }
}

fn with_proxy(options, proxy) {
    // 宿主另会检查 CONNECT 地址及是否包含口令。省略时使用宿主系统代理。
    if proxy != () && proxy != "" { options.proxy = proxy; }
    options
}

fn require_guest(m) {
    if status(read_account(m)).loggedIn { throw "请先退出已登录的账号，再切换登录"; }
}

fn login_result(response) {
    // 挑战和限流都是本站的决定，不重发密码，也不把站点正文或凭据带回 UI。
    // 网页验证这条消息的前缀供账号面板识别，以便用户自行在官方页面继续。
    let body = response.body.to_lower();
    if response.status == 429 || body.contains("too many login attempts")
        || body.contains("you may not attempt to log in") {
        throw "登录过于频繁，请稍后重试";
    }
    if response.status == 403 || (type_of(response.headers) == "map" && response.headers["cf-mitigated"] == "challenge")
        || body.contains("just a moment") || body.contains("challenge-form")
        || body.contains("cf-challenge") || body.contains("cf-turnstile") || body.contains("cf_chl_opt")
        || body.contains("verify you are human") || body.contains("captcha") {
        throw "论坛要求网页验证，请在官方登录页完成验证。";
    }
    if response.status == 401 || body.contains("username or password was incorrect")
        || body.contains("username or password is incorrect") || body.contains("password was wrong")
        || body.contains("could not find a member using those log in details") {
        throw "论坛用户名或密码错误，请检查后再试";
    }
    if response.status >= 400 { check_status(response.status); }
    // 登录有时以 302 结束；宿主已经处理 Set-Cookie，无需跟随跳转。
    let result = status(read_account(#{}));
    if !result.loggedIn { throw "论坛未确认登录，请检查用户名和密码"; }
    result
}

fn login(m) {
    if type_of(m.username) != "string" || type_of(m.password) != "string"
        || m.username == "" || m.password == "" || m.username.len() > 256 || m.password.len() > 1024 {
        throw "请填写论坛用户名和密码";
    }
    require_guest(m);
    // 只有直接提交表单才清除游客和失效 Cookie，避免误读上一次失败的响应。
    https_session_clear("forum");
    // 和 JHenTai 一样只提交一次官方论坛表单。宿主负责表单编码及会话存储，
    // 不预取不需要的 HTML，不跟随跳转重发密码。
    try {
        let response = https_request(with_proxy(#{
            url: forum() + "?act=Login&CODE=01", session: "forum", method: "POST",
            headers: #{ Referer: forum() + "?act=Login&CODE=00", Origin: "https://forums.e-hentai.org" },
            form: #{ referer: forum() + "?", b: "", bt: "", UserName: m.username,
                PassWord: m.password, CookieDate: 365 }
        }, m.proxy));
        return login_result(response);
    } catch {
        // 即使失败响应中也可能有 Set-Cookie，不保留半完成的会话。
        https_session_clear("forum");
        throw;
    }
}

// ---------------- 网络边界 ----------------

// 先独立解析 authority，不能用 contains("e-hentai.org") 判断站点。
// 文本地址严格限定三种源；图片的非标准端口仅对 H@H 节点开放。
fn address(url) {
    if type_of(url) != "string" || !url.starts_with("https://") || url.len() > 16384
        || url.contains("\\") || url.contains("#") { throw "需要有效的 HTTPS 地址"; }
    let parts = url.sub_string(8).split("/", 2);
    if parts.len() != 2 { throw "缺少站点路径"; }
    let authority = parts[0].split(":");
    let host = authority[0].to_lower();
    if !allowed(host, "abcdefghijklmnopqrstuvwxyz0123456789.-", 253)
        || host.starts_with(".") || host.contains("..")
        || (authority.len() != 1 && !(authority.len() == 2 && digits(authority[1])
            && (host.ends_with(".hath.network") || host.ends_with(".hentaiathome.net")))) {
        throw "站点或端口不受支持";
    }
    let path = parts[1].split("?", 2)[0];
    #{ host: host, path: path }
}

fn is_main(host) { host == "e-hentai.org" || host == "exhentai.org" }

fn credentials(c, host) {
    // igneous 仅属于 Ex；CDN、H@H 等所有图片节点均不获得帐号。
    if !is_main(host) && host != "api.e-hentai.org" { return ""; }
    let result = "nw=1; datatags=1";
    for k in ["ipb_member_id", "ipb_pass_hash", "sk", "star", "sp", "sl", "uconfig", "igneous"] {
        if c[k] == () || (k == "igneous" && host != "exhentai.org") { continue; }
        result += "; " + k + "=" + c[k];
    }
    result
}

fn request_options(url, host, net) {
    let headers = #{ "User-Agent": "ASV-Hentai/1.5.0" };
    let cookie = credentials(net.cookies, host);
    if cookie != "" { headers.Cookie = cookie; }
    with_proxy(#{ url: url, headers: headers }, net.proxy)
}

fn route(url) {
    // 仅允许路径段字面量，避免 URL 解析器归一化 ../ 或 %2e 后改变接口。
    let a = address(url);
    if a.path == "api.php" && (a.host == "api.e-hentai.org" || a.host == "exhentai.org") { return a; }
    if !is_main(a.host) { throw "不是受支持的画廊站点"; }
    if a.path in ["", "popular", "watched", "favorites.php", "toplist.php", "gallerypopups.php",
        "mytags", "home.php", "stats.php", "gallerytorrents.php"] { return a; }
    let p = a.path.split("/");
    if (p.len() == 3 || (p.len() == 4 && p[3] == "")) && p[0] == "g"
        && digits(p[1]) && token(p[2]) { return a; }
    throw "不支持这个站点接口";
}

fn check_status(code) {
    if code == 200 { return; }
    if code == 401 || code == 403 { throw "站点拒绝访问，请检查登录或网页验证状态"; }
    if code == 404 || code == 410 { throw "内容已移除、不可见或链接失效"; }
    if code == 429 { throw "访问过于频繁，请稍后重试"; }
    if code == 509 { throw "图片配额已用完，请等待站点恢复"; }
    throw "站点返回 HTTP " + code.to_string();
}

fn page_body(options) {
    let r = https_request(options);
    check_status(r.status);
    r.body
}

// 只在主动提交时取一次站点绑定的 API 参数。apiuid 取自本次登录，
// apikey 仅存在这一调用的本机栈上，不通过 JS、缓存或日志。
fn credentialed_api(data, host, net) {
    if type_of(data) != "map" { throw "API 参数不正确"; }
    if data.method == "tagsuggest" { return #{method: "tagsuggest", text: data.text}; }
    // 精简视图、云端收藏有时不带标签或页数。只放行站点规定的只读元数据格式，
    // 严格重建参数；既不申请写操作的授权，也不接受前端夹带的账号或其他字段。
    if data.method == "gdata" {
        let list = data.gidlist;
        if type_of(list) != "array" || list.len() == 0 || list.len() > 25 { throw "每次只能查询 1–25 本画廊"; }
        for pair in list {
            if type_of(pair) != "array" || pair.len() != 2 || type_of(pair[0]) != "i64" || pair[0] <= 0
                || !token(pair[1]) || pair[1].len() != 10 { throw "无效的画廊标识"; }
        }
        return #{method: "gdata", gidlist: list, namespace: 1};
    }
    if !status(net.cookies).loggedIn { throw "请先登录"; }
    let ex = host == "exhentai.org";
    let key_url = site(ex);
    if data.method == "setusertag" && !ex {
        key_url += "/mytags?tagset=1";
    } else if data.method in ["taggallery", "votecomment", "rategallery"]
        && digits(data.gid.to_string()) && token(data.token) {
        key_url += "/g/" + data.gid.to_string() + "/" + data.token + "/";
    } else { throw "不支持此项 API 操作"; }
    let html = page_body(request_options(key_url, address(key_url).host, net));
    let key = api_key(html);
    if key == "" { throw "站点未提供操作授权，请确认登录并刷新画廊"; }
    data.apiuid = parse_int(net.cookies.ipb_member_id);
    data.apikey = key;
    data
}

fn api_key(html) {
    let parts = html.split("apikey", 2);
    if parts.len() < 2 { return ""; }
    let value = parts[1].sub_string(0, 128); value.trim();
    if !value.starts_with("=") { return ""; }
    value = value.sub_string(1); value.trim();
    if !value.starts_with("\"") && !value.starts_with("'") { return ""; }
    let pair = value.sub_string(1).split(value[0], 2);
    if pair.len() == 2 && token(pair[0]) { return pair[0]; }
    ""
}

fn form_ok(path, form) {
    if type_of(form) != "map" { return false; }
    let fields = [];
    if path == "gallerypopups.php" {
        fields = ["favcat", "favnote", "apply", "update"];
    } else if path.starts_with("g/") {
        fields = ["commenttext_new", "edit_comment", "commenttext_edit"];
    } else if path == "mytags" {
        fields = ["usertag_action", "tagname_new", "tagcolor_new", "usertag_target",
            "tagweight_new", "taghide_new", "tagwatch_new", "modify_usertags[]"];
    } else { return false; }
    for name in form.keys() { if !(name in fields) { return false; } }
    true
}

fn without_scripts(html) {
    // 不把页面脚本（含登录态 API 参数）发回。Rhai 没有 HTML DOM；
    // 这里专门裁去站点的脚本段，不当作 XSS 过滤器，前端仍只读 DOM 文本。
    let parts = html.split("<script");
    let out = parts[0];
    for i in 1..parts.len() {
        let tails = parts[i].split("</script>", 2);
        if tails.len() != 2 { throw "站点页面不完整，请刷新"; }
        out += tails[1];
    }
    if out.contains("var apikey") || out.contains("ipb_pass_hash=") || out.to_lower().contains("<script") {
        throw "站点返回异常，请重新登录或更新扩展";
    }
    out
}

// 只从宿主已验证格式的论坛会员号派生名称，不接受页面提供的会话名。
// 宿主还会按主机、端口、路径筛选，E 和 Ex 的同名偏好不会互相串用。
// 独立于 forum：站点更新偏好时不能改动网页登录及原生阅读的身份快照。
fn favorites_session(c) {
    "favorites-" + c.ipb_member_id
}

fn capture_favorites(opts, host, c) {
    let name = favorites_session(c);
    // capture_session 只接收本跳的响应。每一跳都重新读取匹配目标地址的偏好，
    // 包括 302 刚写入的排序值。只合并白名单，不接受身份、Ex 凭据或任意头。
    let raw = https_session_cookie(name, opts.url);
    for part in raw.split(";") {
        let kv = part.split("=", 2);
        let key = kv[0]; key.trim();
        if kv.len() != 2 || !(key in ["sk", "sp", "sl", "uconfig"]) { continue; }
        let v = kv[1]; v.trim();
        if allowed(v, "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-./=+%~:", 4096)
            && !(v.to_lower() in ["deleted", "null", "undefined"]) {
            c[key] = v;
        }
    }
    opts.headers.Cookie = credentials(c, host);
    opts.capture_session = name;
    opts
}

// inline_set 会改变站点排序，只能发送一次。站点的 Location 有时丢失分组或搜索词；
// 在验证它确实指回本站收藏页后，复用原始查询字节（不解码、不重复转义）。
fn favorites_after_sort(url) {
    let parts = url.split("?", 2);
    if parts.len() < 2 { return ""; }
    let query = "";
    let sorting = false;
    for pair in parts[1].split("&") {
        if pair.starts_with("inline_set=") {
            if sorting || !(pair in ["inline_set=fs_f", "inline_set=fs_p"]) { throw "无效的收藏排序"; }
            sorting = true;
        } else if pair != "" {
            query += if query == "" { "?" } else { "&" };
            query += pair;
        }
    }
    if sorting { parts[0] + query } else { "" }
}

fn text_request(m, net) {
    let a = route(m.url);
    let opts = request_options(m.url, a.host, net);
    let base = site(a.host == "exhentai.org");
    if m.referer != () && m.referer != "" {
        let ref = route(m.referer);
        if ref.host != address(base + "/").host { throw "页面来源与本站不符"; }
        opts.headers.Referer = m.referer;
    }
    if a.path == "api.php" {
        opts.method = "POST";
        opts.headers.Origin = base;
        opts.json = credentialed_api(m.json, a.host, net);
        let result = page_body(opts);
        if result.contains("apikey") { throw "API 授权失败，请刷新后再试"; }
        return result;
    }
    if m.json != () { throw "此地址不支持 JSON 请求"; }
    if m.form != () {
        if !form_ok(a.path, m.form) { throw "不支持此表单"; }
        if !status(net.cookies).loggedIn { throw "请先登录"; }
        opts.method = "POST";
        opts.headers.Origin = base;
        opts.form = m.form;
    }
    let favorites = a.path == "favorites.php" && m.form == ();
    let sorted = if favorites { favorites_after_sort(m.url) } else { "" };
    // 即使前端误传能力标志，手动 Cookie（包括只补 igneous）也不读写偏好会话。
    let capture = favorites && m.captureSession == true && (m.cookie == () || m.cookie == "")
        && net.cookies.ipb_member_id != ();
    // 只允许本站的有限跳转。表单提交后只跟随 302/303 GET，不重发副作用。
    for hop in 0..3 {
        if capture && address(opts.url).path == "favorites.php" {
            if hop > 0 && read_account(#{}).ipb_member_id != net.cookies.ipb_member_id {
                throw "登录账号已改变，请重新打开扩展";
            }
            opts = capture_favorites(opts, a.host, net.cookies);
        }
        let r = https_request(opts);
        if r.status in [301, 302, 303, 307, 308] {
            if m.form != () && hop == 0 && !(r.status in [302, 303]) { throw "站点要求重新提交，请刷新确认"; }
            if !r.redirect_url.starts_with(base + "/") || route(r.redirect_url).host != a.host {
                // Ex 会把没有访问权限的读者送回另一站。绝不带凭据跟随跨域跳转。
                if a.host == "exhentai.org" && m.form == () { throw "ExHentai 未确认访问权限"; }
                throw "站点要求跳转，请在浏览器确认登录";
            }
            if sorted != "" {
                if address(r.redirect_url).path != "favorites.php" || hop != 0 {
                    throw "收藏排序跳转异常，请刷新确认";
                }
                opts = request_options(sorted, a.host, net);
            } else {
                opts = request_options(r.redirect_url, a.host, net);
            }
            continue;
        }
        check_status(r.status);
        if a.host == "exhentai.org" && m.form == () && r.body == "" { throw "ExHentai 未确认访问权限"; }
        let target = address(opts.url).path;
        if m.form != () && target == "gallerypopups.php" && r.body.contains("window.close()") {
            return "<p id=\"favorite-saved\">ok</p>";
        }
        if target == "gallerytorrents.php" { return magnet_list(r.body); }
        return without_scripts(r.body);
    }
    throw "站点跳转次数过多";
}

// ---------------- 站点页面的少量私有字段 ----------------

// 站点模板的属性可能是单双引号或包含额外空白。只提取目标属性，
// 不执行事件代码，不用 HTML 内出现的任意字符串作为本机动作。
fn attr_value(tag, name) {
    tag.replace('\n', ' '); tag.replace('\r', ' '); tag.replace('\t', ' ');
    let pair = tag.split(" " + name, 2);
    if pair.len() < 2 { return ""; }
    let rest = pair[1]; rest.trim();
    if !rest.starts_with("=") { return ""; }
    rest = rest.sub_string(1); rest.trim();
    if rest.starts_with("'") || rest.starts_with("\"") {
        let q = rest[0];
        rest = rest.sub_string(1).split(q, 2)[0];
    } else {
        rest = rest.split(" ", 2)[0];
    }
    rest.replace("&amp;", "&"); rest.replace("&#38;", "&");
    rest
}

fn magnet_list(html) {
    // Tracker 的下载链接可能包含个人标识，不能回传 href。只保留公开信息。
    let records = [];
    for part in html.split("<a ").extract(1) {
        let a = part.split(">", 2);
        if a.len() != 2 { continue; }
        let href = attr_value(" " + a[0], "href");
        if !href.contains(".torrent") { continue; }
        let hash = href.split(".torrent", 2)[0].split_rev("/", 2)[0].to_lower();
        if hash.len() != 40 || !allowed(hash, "0123456789abcdef", 40) { continue; }
        let title = a[1].split("<", 2)[0]; title.trim();
        records.push(#{ title: title.sub_string(0, 300), hash: hash });
    }
    json_stringify(records)
}

fn server_key(html) {
    for mark in ["nl('", "nl(\""] {
        let s = html.split(mark, 2);
        if s.len() == 2 {
            let key = s[1].split(mark[3], 2)[0];
            if allowed(key, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-", 128) {
                return key;
            }
        }
    }
    ""
}

fn extract_image(html, original, origin) {
    if html.contains("pane_images") { throw "请将站点的多页查看器切回默认模式"; }
    let src = "";
    for part in html.split("<img").extract(1) {
        let tag = part.split(">", 2)[0];
        if attr_value(tag, "id") == "img" { src = attr_value(tag, "src"); break; }
    }
    if src.contains("/509.gif") || html.contains("You have exceeded your image") {
        throw "图片配额已用完，请等待站点恢复";
    }
    if src == "" {
        if html.contains("Just a moment") { throw "站点要求浏览器验证，请检查登录"; }
        throw "未找到书页，请刷新画廊或检查登录";
    }
    // 有的书页本身已是原图，页面不会再提供 fullimg 链接。
    if original {
        for part in html.split("<a ").extract(1) {
            let href = attr_value(" " + part.split(">", 2)[0], "href");
            if href.starts_with("fullimg.php?") { href = "/" + href; }
            if href.starts_with("/fullimg.php?") { href = origin + href; }
            if href.starts_with(origin + "/fullimg.php?") { return href; }
        }
    }
    if src.starts_with("//") { return "https:" + src; }
    if src.starts_with("/") { return origin + src; }
    src
}

fn image_options(url, referrer, net) {
    let a = address(url);
    let h = a.host;
    let cdn = h == "ehgt.org" || h.ends_with(".ehgt.org") || h.ends_with(".hath.network")
        || h.ends_with(".hentaiathome.net") || h.ends_with(".exhentai.org") || h.ends_with(".e-hentai.org");
    if !cdn && !(is_main(h) && (a.path == "fullimg.php" || a.path.starts_with("img/") || a.path.starts_with("t/"))) {
        throw "图片不属于允许的图源";
    }
    // 不借缩略图发起带 Cookie 的请求。仅访问该站自己的原图入口时需要认证。
    let opts = request_options(url, if is_main(h) && a.path == "fullimg.php" && referrer != "" { h } else { "" }, net);
    if referrer != "" {
        opts.headers.Referer = if is_main(h) { referrer } else { site(referrer.starts_with("https://exhentai.org/")) + "/" };
    }
    opts
}

fn resolve_page(url, prefix, n, original, retry, net) {
    let ids = prefix.split("-");
    let origin = site(ids[0] == "ex");
    if type_of(url) != "string" || !url.starts_with(origin + "/s/") { throw "缺少书页链接，请刷新画廊"; }
    let page = url.sub_string(origin.len() + 3).split("/");
    if page.len() != 2 || !token(page[0]) || page[1] != ids[1] + "-" + n.to_string() {
        throw "书页链接与画廊或页码不符";
    }
    let opts = request_options(url, address(url).host, net);
    opts.headers.Referer = origin + "/g/" + ids[1] + "/" + ids[2] + "/";
    let html = page_body(opts);
    // 用户点重试才启用站点提供的换线参数，避免后台重复消耗图片配额。
    if retry {
        let key = server_key(html);
        if key != "" {
            opts.url += "?nl=" + key;
            html = page_body(opts);
        }
    }
    let src = extract_image(html, original, origin);
    let img = image_options(src, url, net);
    if address(src).path == "fullimg.php" && !src.starts_with(origin + "/fullimg.php?") {
        throw "原图站点与画廊不符";
    }
    img
}

// 带请求头的 https_download 不跟随重定向。原图通常从 fullimg.php 跳到 CDN；
// 先发 HEAD 确认目标，每次跳转重新生成参数，避免把 Cookie 带到图片节点。
fn fetch_image(opts, path, net) {
    let need_location = address(opts.url).path == "fullimg.php";
    for hop in 0..4 {
        if need_location {
            let head = opts; head.method = "HEAD";
            let response = https_request(head);
            if response.status in [301, 302, 303, 307, 308] {
                if response.redirect_url == "" { throw "原图重定向无效"; }
                opts = image_options(response.redirect_url, "", net);
                need_location = false;
                continue;
            }
            if response.status != 405 { check_status(response.status); }
        }
        try {
            return https_download(opts, path);
        } catch (e) {
            if !e.to_string().contains("HTTP 30") { throw; }
            need_location = true;
        }
    }
    throw "图片重定向次数过多，请刷新后重试";
}

// ---------------- 本机图片缓存 ----------------
// pages/{站点}-{gid}-{token}/{normal|original}/{从1开始的页码}[.r].{扩展名}
// 文件名不含画廊标题、远端文件名或访问凭据。fs_list 返回的是绝对路径。

fn good_prefix(s) {
    if type_of(s) != "string" || s.len() > 30 { return false; }
    let p = s.split("-");
    p.len() == 3 && (p[0] in ["eh", "ex"]) && digits(p[1]) && p[1][0] != '0'
        && p[2].len() == 10 && token(p[2])
}

fn magic(buf) {
    // fs_read_chunk 按 Base64 输出。只比较图像格式固定的头字节，
    // 避免把状态码为 200 的验证页当作已下载书页或传给 WebView。
    if buf.starts_with("/9j/") { return "image/jpeg"; }
    if buf.starts_with("iVBORw0KGgo") { return "image/png"; }
    if buf.starts_with("R0lGODlh") || buf.starts_with("R0lGODdh") { return "image/gif"; }
    if buf.starts_with("UklGR") && buf.sub_string(11, 5) == "XRUJQ" { return "image/webp"; }
    ""
}

fn image_info(path) {
    let head = fs_read_chunk(path, 0, 12);
    let mime = magic(head.base64);
    if head.size < 12 || mime == "" { return (); }
    #{ size: head.size, mime: mime, path: path }
}

fn find_page(folder, page) {
    let base = path_join(folder, page.to_string());
    for slot in ["", ".r"] {
        for ext in [".jpg", ".png", ".webp", ".gif"] {
            let path = base + slot + ext;
            if !fs_exists(path) { continue; }
            let info = image_info(path);
            if info != () { return info; }
        }
    }
    ()
}

fn scan(folder) {
    let list = [];
    let seen = #{};
    if !fs_exists(folder) { return list; }
    for path in fs_list(folder) {
        let parts = path.sub_string(folder.len() + 1).split(".");
        if parts.len() == 3 && parts[1] == "r" { parts.remove(1); }
        if parts.len() != 2 || !digits(parts[0]) || parts[0][0] == '0'
            || !(parts[1] in ["jpg", "png", "gif", "webp"]) || seen[parts[0]] == true { continue; }
        let n = parse_int(parts[0]);
        if positive(n) && image_info(path) != () {
            seen[parts[0]] = true;
            list.push(n);
        }
    }
    list.sort();
    list
}

fn store_page(folder, m, net) {
    let cached = find_page(folder, m.page);
    if cached != () && m.retry != true { return #{ size: cached.size }; }
    let opts = resolve_page(m.url, m.prefix, m.page, m.original, m.retry == true, net);
    let ext = address(opts.url).path.split_rev(".", 2)[0].to_lower();
    // URL 没有扩展名时只用 jpg 作为宿主能识别的本地入口，解码按文件头进行。
    if !(ext in ["jpg", "png", "gif", "webp"]) { ext = "jpg"; }
    fs_mkdir(folder);
    // 文件头正确也可能无法解码。显式重试时在两个文件名间轮换：宿主保证
    // 单文件原子提交，不提供覆盖或改名。新图完整到达并通过格式检查后才删旧图；
    // 即使在两步间取消，scan 也只统计一页，仍可再次重试。
    let base = path_join(folder, m.page.to_string());
    let slot = if cached != () && !cached.path.starts_with(base + ".r.") { ".r" } else { "" };
    let path = base + slot + "." + ext;
    if fs_exists(path) {
        let old = image_info(path);
        if old != () && (cached == () || !fs_exists(cached.path)) { return #{ size: old.size }; }
        // 仅清理本页未采用的备用文件或无效响应，不影响当前可读文件。
        fs_remove(path);
    }
    try {
        fetch_image(opts, path, net);
    } catch (e) {
        // 另一标签可能已抢先完成同一页；宿主的临时文件提交保证不覆盖。
        let other = find_page(folder, m.page);
        if other != () && (cached == () || other.path != cached.path) { return #{ size: other.size }; }
        throw;
    }
    let info = image_info(path);
    if info == () {
        fs_remove(path);
        throw "站点未返回有效图片，请检查配额或重试";
    }
    if cached != () && fs_exists(cached.path) { fs_remove(cached.path); }
    #{ size: info.size }
}

fn thumb(root, m) {
    if !allowed(m.nonce, "0123456789abcdef", 32) || m.nonce.len() != 32 {
        throw "无效的缩略图请求";
    }
    let folder = path_join(root, "previews");
    let path = path_join(folder, m.nonce + ".tmp");
    // 临时文件用页面随机数区分并发请求，一次最多向页面传 1 MiB。
    let net = #{proxy: m.proxy, cookies: #{}};
    let opts = image_options(m.url, "", net);
    // 不让失效的预览节点像原图那样持续占用连接两分钟；失败不自动重发。
    opts.timeout_ms = 30000;
    fs_mkdir(folder);
    let size = fetch_image(opts, path, net);
    try {
        if size > 1048576 { throw "缩略图过大"; }
        if size < 12 { throw "站点未返回有效缩略图"; }
        let part = fs_read_chunk(path, 0, size);
        part.mime = magic(part.base64);
        if part.size != size || part.mime == "" { throw "站点未返回有效缩略图"; }
        fs_remove(path);
        return part;
    } catch (e) {
        if fs_exists(path) { fs_remove(path); }
        throw;
    }
}

fn clear_cache(root, keep) {
    if type_of(keep) != "array" { throw "缺少保留列表"; }
    let dir = path_join(root, "pages");
    let retained = #{};
    for key in keep {
        if !good_prefix(key) { throw "保留列表含无效书目"; }
        retained[key.to_lower()] = true;
    }
    if fs_exists(dir) {
        for path in fs_list(dir) {
            let key = path.sub_string(dir.len() + 1);
            if good_prefix(key) && retained[key.to_lower()] != true { fs_remove(path); }
        }
    }
    let previews = path_join(root, "previews");
    if fs_exists(previews) { fs_remove(previews); }
    true
}

// 页面只可按内部书目标识和整数页码淘汰图片。不可传绝对路径或文件名。
// 每个批次都按新旧两个槽和白名单后缀定位，目录及会话文件不在操作范围内。
fn evict(root, items) {
    if type_of(items) != "array" || items.len() > 32 { throw "缓存清理批次过大"; }
    let dir = path_join(root, "pages");
    for item in items {
        if !good_prefix(item.prefix) || !positive(item.page) { throw "缓存条目无效"; }
        let book = path_join(dir, item.prefix);
        let folder = path_join(book, if item.original == true { "original" } else { "normal" });
        let base = path_join(folder, item.page.to_string());
        for slot in ["", ".r"] {
            for ext in [".jpg", ".png", ".webp", ".gif"] {
                let file = base + slot + ext;
                if fs_exists(file) { fs_remove(file); }
            }
        }
    }
    true
}

// 动态回调与标签页不共享内存。chapter 只在宿主内传递，
// 不传整条消息、临时 Cookie、标题或短期图片 URL。登出由宿主撤销整本。
fn dynamic_gallery(folder, m, title) {
    if m.original || (m.cookie != () && m.cookie != "") { throw "临时 Cookie 或优先原图请分段打开"; }
    if m.start != 1 || !positive(m.batch) || m.batch > m.count || type_of(m.index) != "map" {
        throw "缺少书页索引，请刷新画廊";
    }
    for n in m.index.keys() {
        let key = m.index[n];
        if !digits(n) || n.starts_with("0") || parse_int(n) > m.count || !token(key) || key.len() != 10 {
            throw "书页索引与图集不符";
        }
    }
    let chapter = with_proxy(#{
        prefix: m.prefix, member: status(account(m)).member, batch: m.batch, index: m.index
    }, m.proxy);
    // 1.5+ 才能返回 asset。路径来自宿主私有目录，绝不采用页面提供的路径。
    if m.gallery_id != () { chapter.folder = folder; }
    let gallery = with_proxy(#{
        action: "open_dynamic_gallery", count: m.count, page: m.page, title: title,
        chapter: json_stringify(chapter), session: "forum", prefetch: "none"
    }, m.proxy);
    if m.gallery_id != () { gallery.gallery_id = m.gallery_id; }
    [gallery, reply(#{count: m.count, start: 1, page: m.page})]
}

fn native_link(ch, n, net) {
    let ids = ch.prefix.split("-");
    let origin = site(ids[0] == "ex");
    let suffix = "/" + ids[1] + "-" + n.to_string();
    let known = ch.index[n.to_string()];
    if known != () { return origin + "/s/" + known + suffix; }
    // 每组大小由站点设置决定。跨组跳页只查询对应目录，不遍历此前的目录。
    let group = (n - 1) / ch.batch;
    let url = origin + "/g/" + ids[1] + "/" + ids[2] + "/?p=" + group.to_string() + "&hc=1";
    let html = text_request(#{url: url}, net);
    for part in html.split("<a").extract(1) {
        let href = attr_value(part.split(">", 2)[0], "href").split("?", 2)[0].split("#", 2)[0];
        if href.starts_with("/s/") { href = origin + href; }
        if href.starts_with("//") { href = "https:" + href; }
        if href.ends_with("/") { href.truncate(href.len() - 1); }
        if !href.starts_with(origin + "/s/") || !href.ends_with(suffix) { continue; }
        let key = href.sub_string(origin.len() + 3, 10);
        if token(key) && href == origin + "/s/" + key + suffix { return href; }
    }
    ""
}

fn resolve_native(ctx) {
    let ch = json_parse(ctx.chapter);
    let cookies = read_account(#{});
    if status(cookies).member != ch.member { return #{error: "login_required"}; }
    // 每次翻页按实际文件检查，包括打开后才下载的页和重试槽。只交相对路径，
    // 由宿主核对私有目录与文件版本；命中不查站点目录也不请求 /s/。
    if ch.folder != () {
        let cached = find_page(ch.folder, ctx.page);
        if cached != () {
            let file = cached.path.sub_string(ch.folder.len() + 1);
            return #{asset: "pages/" + ch.prefix + "/normal/" + file};
        }
    }
    let net = #{cookies: cookies, proxy: ch.proxy};
    try {
        let link = native_link(ch, ctx.page, net);
        if link == "" { return #{error: "not_found"}; }
        // 宿主遇到签名过期会重新调用。重新读 /s/ 即可，不自动消耗另一次换线配额。
        let image = resolve_page(link, ch.prefix, ctx.page, false, false, net);
        #{url: image.url, headers: image.headers}
    } catch (e) {
        // 宿主只接收结构化状态，解析异常和服务端原文都不交给页面。
        if ch.folder != () {
            if e.starts_with("站点要求浏览器验证") { return #{error: "challenge_required"}; }
            if e.starts_with("图片配额已用完") { return #{error: "quota_exhausted"}; }
            if e.starts_with("ExHentai 未确认访问权限") { return #{error: "forbidden"}; }
        }
        if e.starts_with("访问过于频繁") || e.starts_with("图片配额已用完") {
            return #{error: "rate_limited"};
        }
        if e.starts_with("站点拒绝访问") || e.starts_with("站点要求浏览器验证") {
            return #{error: "login_required"};
        }
        if e.starts_with("内容已移除") { return #{error: "not_found"}; }
        throw;
    }
}

// ---------------- 下载位置与本地副本 ----------------
//
// 缓存、断点续传和 SharedBuffer 都依赖宿主私有目录。自选文件夹保存独立副本，
// 不改变原件位置，也不把外部文件纳入清缓存、移除下载或删除插件数据的范围。
// 视图只传书目编号、画质、页数与标题；目录只能来自系统选择框或脚本自己的记录。
fn local_path(s) {
    // Windows 的 canonicalize 会给本地绝对路径加上长路径前缀。
    if s.starts_with("\\\\?\\") { s = s.sub_string(4); }
    if s.len() < 3 || !allowed(s.sub_string(0, 1).to_lower(), "abcdefghijklmnopqrstuvwxyz", 1)
        || s.sub_string(1, 2) != ":\\" { throw "请选择本机磁盘中的文件夹"; }
    for part in s.sub_string(3).split("\\") {
        if part == "." || part == ".." || part.ends_with(".") || part.ends_with(" ")
            || part.contains(":") || part.contains("/") || part.contains("\"")
            || part.contains("\n") || part.contains("\r") || part.contains("*") || part.contains("?") {
            throw "文件夹路径无效，请重新选择";
        }
    }
    s
}

fn download_dir(root) {
    let file = path_join(root, "download-dir.txt");
    let path = if fs_exists(file) { fs_read(file) } else { "" };
    if path != "" { return #{path: local_path(path), custom: true}; }
    #{path: local_path(path_join(root, "pages")), custom: false}
}

fn book_dir(folder) {
    // 某本书的实际导出目录不随“下一本下载到哪里”的设置改变。
    let file = path_join(folder, "export-dir.txt");
    if fs_exists(file) {
        let path = local_path(fs_read(file));
        if fs_exists(path) { return #{path: path, custom: true}; }
    }
    #{path: local_path(folder), custom: false}
}

fn reveal_dir(dir) {
    if !fs_exists(dir.path) { throw "文件夹不存在，请先下载或重新选择位置"; }
    // 只许打开文件夹。即使旧目录被替换为可执行文件也不能交给资源管理器。
    try { fs_list(dir.path); } catch { throw "无法访问下载文件夹"; }
    let explorer = path_join(local_path(env_get("SystemRoot")), "explorer.exe");
    let result = exec(explorer, [dir.path]);
    // 由已有的资源管理器实例接管时，explorer.exe 也可能返回 1。
    if !result.success && result.code != 1 { throw "无法启动资源管理器，请复制路径后手动打开"; }
    dir
}

// 宿主暂无选目录与二进制复制动作，只在用户明确要求时调用 Windows 自带组件。
// -Command 后的参数也会被 PowerShell 解析；故不拼入路径/标题，不传未编码 JSON。
// 末尾实参按 Unicode 码点序列化，只可能含 u、数字和下划线，解码后仅作数据使用。
fn windows_folders(request) {
    let arg = "u";
    for c in json_stringify(request).to_chars() { arg += c.to_int().to_string() + "_"; }
    if arg.len() > 20000 { throw "目录过长，请选择更短的本机路径"; }
    let exe = path_join(local_path(env_get("SystemRoot")), "System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    let command = #"& { param([string]$raw)
        $ErrorActionPreference = 'Stop'
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        $text = -join ($raw.Substring(1).TrimEnd('_').Split('_') | ForEach-Object { [char]::ConvertFromUtf32([int]$_) })
        $data = ConvertFrom-Json -InputObject $text

        function Check-Directory([string] $path) {
            $folder = [IO.DirectoryInfo]::new($path)
            if ($folder.FullName -notmatch '^[a-z]:\\' -or !($folder.Exists) -or
                [IO.DriveInfo]::new($folder.Root.Name).DriveType -notin @('Fixed','Removable')) { exit 12 }
            while ($null -ne $folder) {
                if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 12 }
                $folder = $folder.Parent
            }
        }
        if ($data.choose) {
            Add-Type -AssemblyName System.Windows.Forms
            [Windows.Forms.Application]::EnableVisualStyles()
            $dialog = [Windows.Forms.FolderBrowserDialog]::new()
            $dialog.Description = '选择 ASV-Hentai 的下载文件夹。每本书保存到独立子目录。'
            $dialog.ShowNewFolderButton = $true
            if ([IO.Directory]::Exists($data.path)) { $dialog.SelectedPath = $data.path }
            $owner = [Windows.Forms.Form]::new()
            $owner.ShowInTaskbar = $false
            $owner.Opacity = 0
            $owner.TopMost = $true
            try {
                $owner.Show()
                if ($dialog.ShowDialog($owner) -ne [Windows.Forms.DialogResult]::OK) { return }
                $dest = $dialog.SelectedPath
            } finally { $dialog.Dispose(); $owner.Dispose() }
        } else {
            $dest = $data.path
        }
        Check-Directory $dest
        $dest = [IO.Path]::GetFullPath($dest)
        $private = [IO.Path]::GetFullPath($data.root).TrimEnd('\') + '\'
        if (($dest.TrimEnd('\') + '\').StartsWith($private,[StringComparison]::OrdinalIgnoreCase)) { exit 13 }
        if ($data.choose) { [Console]::Write($dest); return }

        # 只从插件的指定书目目录读正规图像，跳过链接、无关文件以及同页的备用槽。
        Check-Directory $data.source
        $files = @{}
        foreach ($file in [IO.DirectoryInfo]::new($data.source).GetFiles()) {
            if ($file.Name -cnotmatch '^([1-9][0-9]{0,4})(\.r)?\.(jpg|png|webp|gif)$') { continue }
            $page = [int]$Matches[1]
            if ($page -gt $data.count -or ($Matches[2] -and $files[$page])) { continue }
            if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 14 }
            $stream = $file.OpenRead()
            try {
                $header = [byte[]]::new(12)
                if ($stream.Read($header, 0, 12) -ne 12) { continue }
                $magic = [Convert]::ToBase64String($header)
            } finally { $stream.Dispose() }
            $ext = switch -CaseSensitive -Regex ($magic) {
                '^/9j/' { 'jpg' }
                '^iVBORw0KGgo' { 'png' }
                '^R0lGOD[ld]h' { 'gif' }
                '^UklGR.{6}XRUJQ' { 'webp' }
            }
            if ($ext) { $files[$page] = @($file.FullName, ('{0:D5}.{1}' -f $page, $ext)) }
        }
        if ($files.Count -ne $data.count) { exit 14 }

        # 标题只用作一个子目录名，无效字符替换，不把链接令牌写进导出路径。
        $title = ($data.title -replace '[\\/:*?"<>|\p{Cc}\p{Cf}]',' ').Trim().TrimEnd('.')
        $name = ($title + ' [' + $data.tag + ']').Trim()
        $target = [IO.Path]::Combine($dest, $name)
        for ($n = 2; [IO.Directory]::Exists($target) -or [IO.File]::Exists($target); $n++) {
            $target = [IO.Path]::Combine($dest, ($name + ' (' + $n + ')'))
        }
        if ($target.Length -gt 235) { exit 15 }
        # 先放在同一根目录内的独立暂存目录中。只有整本复制完才改名，永不覆盖或删除用户文件。
        $tmp = [IO.Path]::Combine($dest, ('ASV-Hentai-partial-' + [Guid]::NewGuid().ToString('N')))
        [void][IO.Directory]::CreateDirectory($tmp)
        Check-Directory $tmp
        for ($n = 1; $n -le $data.count; $n++) {
            [IO.File]::Copy($files[$n][0], [IO.Path]::Combine($tmp, $files[$n][1]), $false)
        }
        [IO.Directory]::Move($tmp, $target)
        [Console]::Write($target)
    }"#;
    let result = exec(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-WindowStyle",
        "Hidden", "-Command", command, arg]);
    if result.code == 12 { throw "请选择本机磁盘或移动硬盘中的普通文件夹，不支持网络路径或目录链接"; }
    if result.code == 13 { throw "请选择插件私有数据目录以外的位置"; }
    if result.code == 14 { throw "本机图片不完整，请补全下载后再导出"; }
    if result.code == 15 { throw "导出路径过长，请选择更短的目录"; }
    if !result.success || result.stdout_truncated { throw "无法完成文件夹操作，请检查写入权限、磁盘空间和 Windows PowerShell 可用性"; }
    if result.stdout == "" { return (); }
    local_path(result.stdout)
}

fn choose_download_dir(root, reset) {
    let path = "";
    if !reset {
        path = windows_folders(#{choose: true, root: local_path(root), path: download_dir(root).path});
        if path == () { return (); }
    }
    fs_mkdir(root);
    fs_write(path_join(root, "download-dir.txt"), path);
    download_dir(root)
}

fn export_book(root, folder, m) {
    let dir = download_dir(root);
    if !dir.custom { return #{path: local_path(folder), custom: false}; }
    if !positive(m.count) || !fs_exists(folder) { throw "请先下载整本，再导出到自选文件夹"; }
    let title = if type_of(m.title) == "string" { m.title } else { "" };
    title.truncate(64);
    let parts = m.prefix.split("-");
    let tag = parts[0].to_upper() + "-" + parts[1] + if m.original { " 原图" } else { " 标准" };
    let path = windows_folders(#{choose: false, root: local_path(root), path: dir.path,
        source: local_path(folder), count: m.count, title: title, tag: tag});
    if path == () { throw "没有生成下载副本"; }
    fs_write(path_join(folder, "export-dir.txt"), path);
    #{path: path, custom: true}
}

fn native_gallery(folder, m) {
    if !positive(m.start) || !positive(m.count) || m.start + m.count > 10001
        || m.page < m.start || m.page >= m.start + m.count { throw "请检查原生图集页码范围"; }
    if m.urls != () && (type_of(m.urls) != "array" || (m.urls.len() != 0 && m.urls.len() != m.count)) {
        throw "书页索引与图集不符";
    }
    if m.gallery_id != () && (!allowed(m.gallery_id, "0123456789abcdef", 32) || m.gallery_id.len() != 32) {
        throw "无效的图集标识";
    }
    let title = m.title;
    if type_of(title) != "string" { title = "E-Hentai"; }
    title.replace("\n", " "); title.replace("\r", " "); title.replace("\t", " ");
    title.trim(); title.truncate(256);
    if title == "" { title = "E-Hentai"; }
    // 已下载整本必须是纯本机清单。宿主即使收到全是本地文件，只要带 title
    // 或 gallery_id 也会建成在线只读图集。此处只交路径和起始页，不触网补页。
    let offline = m.offline == true;
    if offline && (m.dynamic == true || m.start != 1 || (m.urls != () && m.urls.len() != 0)) {
        throw "离线阅读只能打开本机整本图片";
    }
    if m.dynamic == true { return dynamic_gallery(folder, m, title); }
    let paths = [];
    let network = 0;
    let net = ();
    for i in 0..m.count {
        let n = m.start + i;
        let cached = find_page(folder, n);
        if cached != () { paths.push(cached.path); continue; }
        if m.urls == () || m.urls.len() == 0 || m.urls[i] == "" {
            throw "第 " + n.to_string() + " 页未缓存，请补全下载或在线阅读";
        }
        // 原生图集一次提交整段，/s/ 只能逐页解析。限制在线段避免浪费配额；
        // 缓存命中页不计入该限制，下载完成的整本最多可开 10000 页。
        network += 1;
        if network > 10 { throw "在线原生图集请每次最多打开 10 页"; }
        if net == () { net = #{cookies: account(m), proxy: m.proxy}; }
        let image = resolve_page(m.urls[i], m.prefix, n, m.original, m.retry == true, net);
        paths.push(#{url: image.url, headers: image.headers});
    }
    if offline {
        return [#{action: "open_gallery", paths: paths, page: m.page},
            reply(#{count: m.count, start: 1, page: m.page, offline: true})];
    }
    let gallery = #{action: "open_gallery", title: title, paths: paths, page: m.page - m.start + 1};
    if m.gallery_id != () { gallery.gallery_id = m.gallery_id; }
    if network > 0 { gallery = with_proxy(gallery, m.proxy); }
    [gallery, reply(#{count: m.count, start: m.start, page: m.page})]
}

fn handle(ctx) {
    let m = ctx.message;
    if type_of(m) != "map" || type_of(m.op) != "string" { throw "无效的扩展请求"; }
    if m.op == "copy" {
        if type_of(m.text) != "string" || m.text == "" || m.text.len() > 4096 { throw "复制内容无效"; }
        return [#{action: "copy", text: m.text}, reply(true)];
    }
    if m.op == "forum" { return [#{action: "open_url", url: forum() + "?act=Login&CODE=00"}, reply(true)]; }
    let root = ctx.plugin_data_dir;
    if root == "" { throw "无法访问插件数据目录"; }
    if m.op == "status" { return reply(status(account(m))); }
    if m.op == "login" { return reply(login(m)); }
    if m.op == "web_login" {
        // 1.4.0 在脚本执行前给会话做快照。此处只能读，不能先 clear；否则
        // prepare_login 会因会话已变更拒绝开窗。宿主集齐两项后负责原子替换。
        // 目标和名单由脚本固定，不接受页面提供的 URL，也不提前发送 reply。
        require_guest(m);
        return with_proxy(#{
            action: "web_login", url: forum() + "?act=Login&CODE=00",
            session: "forum", cookie_url: forum(),
            required_cookies: ["ipb_member_id", "ipb_pass_hash"],
            allowed_origins: ["https://forums.e-hentai.org", "https://e-hentai.org"]
        }, m.proxy);
    }
    if m.op == "logout" {
        // 退出时只信宿主保存的身份。论坛会话损坏时也必须能通过这里重置。
        let saved = #{};
        try { saved = read_account(#{}); } catch {}
        https_session_clear("forum");
        if saved.ipb_member_id != () { https_session_clear(favorites_session(saved)); }
        return reply(status(#{}));
    }
    if m.op == "text" { return reply(text_request(m, #{cookies: account(m), proxy: m.proxy})); }
    if m.op == "thumb" { return reply(thumb(root, m)); }
    if m.op == "clear" { return reply(clear_cache(root, m.keep)); }
    if m.op == "evict" { return reply(evict(root, m.items)); }
    if m.op == "release" {
        if type_of(m.id) != "string" || !m.id.starts_with("asset-") { throw "资源标识无效"; }
        release_asset(m.id);
        return reply(true);
    }

    if m.op == "downloadDir" { return reply(download_dir(root)); }
    if m.op == "chooseDownloadDir" || m.op == "resetDownloadDir" {
        return reply(choose_download_dir(root, m.op == "resetDownloadDir"));
    }
    if m.op == "openDir" && m.prefix == () {
        let dir = download_dir(root);
        if !dir.custom { fs_mkdir(dir.path); }
        return reply(reveal_dir(dir));
    }
    if !good_prefix(m.prefix) { throw "无效的画廊标识"; }
    let book = path_join(path_join(root, "pages"), m.prefix);
    if m.op == "remove" {
        if fs_exists(book) { fs_remove(book); }
        return reply(true);
    }
    m.original = m.original == true;
    let folder = path_join(book, if m.original { "original" } else { "normal" });
    if m.op == "bookDir" { return reply(book_dir(folder)); }
    if m.op == "openDir" { return reply(reveal_dir(book_dir(folder))); }
    if m.op == "exportBook" { return reply(export_book(root, folder, m)); }
    if m.op == "scan" { return reply(scan(folder)); }
    if !positive(m.page) { throw "页码应在 1 到 10000 之间"; }
    if m.op == "gallery" { return native_gallery(folder, m); }
    if m.op == "download" {
        return reply(store_page(folder, m, #{cookies: account(m), proxy: m.proxy}));
    }
    if m.op == "asset" || m.op == "chunk" {
        let file = find_page(folder, m.page);
        if file == () { return reply(()); }
        if m.op == "asset" {
            // 1.5+ 只登记当前插件已校验格式和页码的私有缓存。前端只拿到临时编号，
            // 不能传相对路径，也看不到绝对路径。宿主分块读取时会再次核对文件修订。
            let relative = file.path.sub_string(root.len() + 1);
            return reply(#{id: register_asset(relative), mime: file.mime, size: file.size});
        }
        if type_of(m.offset) != "i64" || m.offset < 0 || m.offset >= file.size { throw "无效的图片读取位置"; }
        let data = fs_read_chunk(file.path, m.offset, 1048576);
        data.mime = file.mime;
        return reply(data);
    }
    throw "不支持这个操作";
}
