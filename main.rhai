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
    // 只提交一次官方论坛表单。宿主负责表单编码及会话存储，
    // 不预取不需要的 HTML，不跟随跳转重发密码。
    try {
        let response = https_request(with_proxy(#{
            url: forum() + "?act=Login&CODE=01", session: "forum", method: "POST",
            headers: #{ Referer: forum() + "?act=Login&CODE=00", Origin: "https://forums.e-hentai.org" },
            form: #{ referer: forum() + "?", b: "", bt: "", UserName: m.username,
                PassWord: m.password, CookieDate: 365 }
        }, m.proxy));
        // 仅本次成功回复附上已知用户名，随后可由论坛显示名替换；不写入持久会话。
        let result = login_result(response);
        result.name = m.username.sub_string(0, 120);
        return result;
    } catch {
        // 即使失败响应中也可能有 Set-Cookie，不保留半完成的会话。
        https_session_clear("forum");
        throw;
    }
}

// 属性值里的 > 不是标签末尾（例如 title="a > b"）。只在可能有歧义时逐字判断。
// 返回 [标签, 紧随的文本]；不把任何标签或脚本片段交给界面。
fn profile_part(node) {
    let part = node.split(">", 2);
    if part.len() != 2 || !part[1].contains(">") { return part; }
    let quote = ();
    for (c, i) in node.to_chars() {
        if quote != () {
            if c == quote { quote = (); }
        } else if c == '"' || c == '\'' {
            quote = c;
        } else if c == '>' {
            return [node.sub_string(0, i), node.sub_string(i + 1)];
        }
    }
    []
}

// 只在真实的属性边界读 id / href。title 或 onclick 里的同名字样不算属性。
fn profile_attr(tag, name) {
    let key = " " + name;
    if !tag.contains(key) { return ""; }
    let quote = ();
    for (c, i) in tag.to_chars() {
        if quote != () {
            if c == quote { quote = (); }
        } else if c == '"' || c == '\'' {
            quote = c;
        } else if c == ' ' && tag.sub_string(i, key.len()) == key {
            let rest = tag.sub_string(i + key.len());
            rest.trim();
            if rest.starts_with("=") { return attr_value(tag.sub_string(i), name); }
        }
    }
    ""
}

fn forum_member_link(href, member) {
    let parts = href.split("#", 2)[0].split("?", 2);
    if parts.len() != 2 || !(parts[0] in ["", "index.php", "/index.php", forum(),
        "//forums.e-hentai.org/index.php", "http://forums.e-hentai.org/index.php"]) { return false; }
    let found = false;
    for pair in parts[1].split("&") {
        if !pair.starts_with("showuser=") { continue; }
        if found || pair != "showuser=" + member { return false; }
        found = true;
    }
    found
}

fn profile_name(html, member) {
    // 先排除原始脚本/样式和注释。脚本中的比较号或伪链接不能改变资料栏层级。
    let skip = "";
    let nodes = [];
    for node in html.split("<").extract(1) {
        if skip != "" {
            if skip == "!--" {
                if node.contains("-->") { skip = ""; }
            } else if node.starts_with("/") {
                let closing = node.split(">", 2)[0].to_lower();
                closing.trim();
                if closing == "/" + skip { skip = ""; }
            }
            continue;
        }
        if node.starts_with("!--") {
            if !node.contains("-->") { skip = "!--"; }
            continue;
        }
        let part = profile_part(node);
        if part.len() != 2 { continue; }
        let tag = part[0].to_lower();
        tag.replace('\n', ' '); tag.replace('\r', ' '); tag.replace('\t', ' ');
        tag.trim();
        let element = tag.split(" ", 2)[0];
        if element in ["script", "style"] { skip = element; continue; }
        nodes.push([element, tag, part[1]]);
    }

    let fallback = "";
    let title = "";
    for i in 0..nodes.len() {
        let element = nodes[i][0];
        let tag = nodes[i][1];
        let link = element == "a" && forum_member_link(profile_attr(tag, "href"), member);
        let field = profile_attr(tag, "id") == "profilename";
        if !link && element != "title" && !field { continue; }
        // IP.Board 的 #profilename 首个子元素是名称，后面可能另有头衔。
        // 同名的内层 div 必须配对，不能在遇到第一个 </div> 时截断名称。
        let name = nodes[i][2];
        name.trim();
        let depth = 1;
        let child = "";
        let child_depth = 0;
        let done = false;
        for j in (i + 1)..nodes.len() {
            let inner = nodes[j][0];
            if inner == element { depth += 1; }
            if inner == "/" + element {
                depth -= 1;
                if depth == 0 { break; }
            }
            if done { continue; }
            if field {
                if child == "" {
                    if name != "" { done = true; continue; }
                    child = inner;
                }
                if inner == child { child_depth += 1; }
                if inner == "/" + child {
                    child_depth -= 1;
                    if child_depth == 0 { done = true; continue; }
                }
            }
            name += nodes[j][2];
        }
        if depth != 0 { continue; }
        name.replace("&lt;", "<"); name.replace("&gt;", ">");
        name.replace("&quot;", "\""); name.replace("&#39;", "'");
        name.replace("&#039;", "'"); name.replace("&nbsp;", " "); name.replace("&amp;", "&");
        name.trim();
        if name == "" { continue; }
        if link { return name.sub_string(0, 120); }
        if element == "title" {
            for suffix in [" - Viewing Profile - E-Hentai Forums", " - E-Hentai Forums"] {
                if name.ends_with(suffix) {
                    let cand = name.sub_string(0, name.len() - suffix.len());
                    cand.trim();
                    if cand != "" && !(cand.to_lower() in ["e-hentai forums", "log in", "viewing profile", "board message", "error"]) {
                        title = cand;
                        break;
                    }
                }
            }
        } else { fallback = name; }
    }
    if fallback != "" { fallback.sub_string(0, 120) } else { title.sub_string(0, 120) }
}

// 仅在宿主保存的论坛会话存在 cf_clearance 时附带验证通行证，帮助通过论坛校验；
// 绝不修改 forum 会话，也不向论坛发送 igneous 或其他站点偏好。
fn forum_clearance(m) {
    if m.cookie != () && m.cookie != "" { return ""; }
    let raw = https_session_cookie("forum", forum());
    for part in raw.split(";") {
        let kv = part.split("=", 2);
        let k = kv[0]; k.trim();
        if kv.len() != 2 || k != "cf_clearance" { continue; }
        let v = kv[1]; v.trim();
        if allowed(v, "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-./=+%~:", 4096) {
            return v;
        }
    }
    ""
}

// 普通的 HTTP 403 并不一定是 Cloudflare。只有响应头或验证页特征明确才提示验证。
fn challenged(r) {
    if type_of(r.headers) == "map" && r.headers["cf-mitigated"] == "challenge" { return true; }
    let body = (r.body ?? "").to_lower();
    body.contains("cf_chl_opt") || body.contains("cf-challenge") || body.contains("challenge-form")
        || body.contains("<title>just a moment...")
}

fn forum_body(member, cookie, proxy) {
    let target = forum() + "?showuser=" + member;
    for hop in 0..3 {
        let r = https_request(with_proxy(#{
            url: target,
            headers: #{ "User-Agent": "ASV-Hentai/1.6.5", Cookie: cookie }
        }, proxy));
        if r.status == 429 { check_status(r.status); }
        if challenged(r) { throw "论坛要求 Cloudflare 验证，插件无法读取昵称。"; }
        if r.status in [301, 302, 303, 307, 308] {
            // 只跟随当前会员的同源资料页，不将登录字段带往其他来源或操作。
            if !r.redirect_url.starts_with(forum() + "?") || !forum_member_link(r.redirect_url, member) {
                throw "站点要求跳转，请在浏览器确认登录";
            }
            target = r.redirect_url;
            continue;
        }
        check_status(r.status);
        return r.body;
    }
    throw "站点跳转次数过多";
}

fn profile(m) {
    let c = account(m);
    if c.ipb_member_id == () { return #{ loggedIn: false, member: "", name: "" }; }
    let cookie = "ipb_member_id=" + c.ipb_member_id + "; ipb_pass_hash=" + c.ipb_pass_hash;
    let cf = forum_clearance(m);
    if cf != "" { cookie += "; cf_clearance=" + cf; }
    // 不吞掉论坛的状态码或传输错误。主站回退由账号面板复用配额请求，避免重复 GET。
    let html = forum_body(c.ipb_member_id, cookie, m.proxy);
    if html == "" { throw "站点返回空页面，请检查登录状态和站点访问权限"; }
    let name = profile_name(html, c.ipb_member_id);
    let lower = name.to_lower();
    if name.contains(c.ipb_pass_hash) || (cf != "" && name.contains(cf))
        || lower.contains("ipb_") || lower.contains("igneous=") || lower.contains("cf_clearance=")
        || lower.contains("apikey=") {
        name = "";
    }
    #{ member: c.ipb_member_id, name: name }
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
    let headers = #{ "User-Agent": "ASV-Hentai/1.6.5" };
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
        if a.path == "home.php" {
            // 匿名访问实测为 302 到 bounce_login.php。只识别登录跳转，不放宽路由白名单。
            if r.status in [301, 302, 303, 307, 308] && r.redirect_url.split("?", 2)[0] == base + "/bounce_login.php" {
                throw "E-Hentai 要求重新登录，请更新会话后再检查";
            }
            if r.status != 429 && challenged(r) { throw "站点要求浏览器验证，请在系统浏览器中检查访问状态"; }
        }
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

// 私有页继续兼容原来的 1.jpg 和重试槽；外部书固定五位补零，文件管理器按名称即可顺读。
fn page_name(page, external) {
    let s = page.to_string();
    if external { ("00000" + s).sub_string(s.len()) } else { s }
}

fn page_file(folder, page, external) {
    let base = path_join(folder, page_name(page, external));
    for slot in ["", ".r"] {
        if external && slot != "" { break; }
        for ext in [".jpg", ".png", ".webp", ".gif"] {
            let path = base + slot + ext;
            if !fs_exists(path) { continue; }
            let info = image_info(path);
            if info != () { return info; }
        }
    }
    ()
}

fn find_page(folder, page) { page_file(folder, page, false) }

fn scan(folder, external) {
    let list = [];
    let seen = #{};
    if !fs_exists(folder) { return list; }
    for path in fs_list(folder) {
        let parts = path.sub_string(folder.len() + 1).split(".");
        if !external && parts.len() == 3 && parts[1] == "r" { parts.remove(1); }
        if parts.len() != 2 || !digits(parts[0])
            || !(parts[1] in ["jpg", "png", "gif", "webp"]) || seen[parts[0]] == true { continue; }
        let n = parse_int(parts[0]);
        if positive(n) && parts[0] == page_name(n, external) && image_info(path) != () {
            seen[parts[0]] = true;
            list.push(n);
        }
    }
    list.sort();
    list
}

fn store_page(folder, m, net, external) {
    let cached = page_file(folder, m.page, external);
    // 外部同名文件可能已由读者编辑，不能沿用私有重试槽的删旧替换策略。
    if cached != () && (external || m.retry != true) { return #{ size: cached.size }; }
    let opts = resolve_page(m.url, m.prefix, m.page, m.original, m.retry == true, net);
    let ext = address(opts.url).path.split_rev(".", 2)[0].to_lower();
    // URL 没有扩展名时只用 jpg 作为宿主能识别的本地入口，解码按文件头进行。
    if !(ext in ["jpg", "png", "gif", "webp"]) { ext = "jpg"; }
    if external {
        let base = path_join(folder, page_name(m.page, true));
        for suffix in [".jpg", ".png", ".webp", ".gif"] {
            if fs_exists(base + suffix) { throw "页码对应的文件已存在，请检查文件后再下载"; }
        }
        let path = base + "." + ext;
        // https_download 在目标目录内原子发布且不覆盖。断线和取消都不会留下半张图；
        // 不用中间私有副本，也绝不向通用 fs_remove 传入自选目录内的任何路径。
        fetch_image(opts, path, net);
        let info = image_info(path);
        if info == () { throw "站点未返回有效图片，请移走该页异常文件再重试"; }
        return #{size: info.size};
    }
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

// 脚本根据已绑定的任务自行保护下载，不依赖前端某次传入的保留表是否完整。
fn bound(folder) {
    for name in ["private.download", "chosen.download", "location.download", "ready.download", "export-dir.txt"] {
        if fs_exists(path_join(folder, name)) { return true; }
    }
    false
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
            if good_prefix(key) && retained[key.to_lower()] != true
                && !bound(path_join(path, "normal")) && !bound(path_join(path, "original")) {
                fs_remove(path);
            }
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
        if bound(folder) { continue; }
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
        // 图集打开后用户才把书移动到外部时，旧动态回调也不能复用私有残页或悄悄联网。
        if fs_exists(path_join(ch.folder, "location.download")) { return #{error: "not_found"}; }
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

// ---------------- 下载位置与单副本迁移 ----------------
//
// 每本书按「站点 + 编号 + 令牌 + 画质」在插件私有目录内单独记住实际位置。
// 只用 native picker 的结果或脚本自己的记录；页面不能发送路径。外部文件不参加清理。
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

fn binding(folder) {
    let key = path_join(folder, "location.download");
    if !fs_exists(key) {
        if fs_exists(path_join(folder, "ready.download")) { throw "下载位置记录丢失，请检查本机数据"; }
        return ();
    }
    let location = json_parse(fs_read(key));
    let path = local_path(location.path);
    let id = location.id;
    if !allowed(id, "0123456789abcdef", 32) || id.len() != 32 { throw "下载位置记录损坏"; }
    // 即使盘符再次出现，也必须是当初选定的那一本。逐块读取只校验身份，不启动进程。
    let marker = path_join(path, ".asv-hentai");
    if !fs_exists(marker) || fs_read(marker) != id {
        throw "找不到原下载文件夹或目录标识不符，请连接原磁盘并确认书目位置";
    }
    #{path: path, id: id}
}

fn book_dir(folder, location) {
    if location == () { return #{path: local_path(folder), custom: false}; }
    let ready = path_join(folder, "ready.download");
    if !fs_exists(ready) || fs_read(ready) != location.id {
        throw "本书上次移动未完成，请重试移动或继续下载";
    }
    #{path: location.path, custom: true}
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

// 宿主暂无选目录、移动和链接属性查询动作。选择、迁移、整本扫描时用固定系统组件批处理。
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
            $dialog.Description = $data.prompt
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

        function Check-Book([string] $path) {
            Check-Directory $path
            foreach ($file in [IO.DirectoryInfo]::new($path).GetFileSystemInfos()) {
                if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 12 }
            }
        }
        if ($data.verify) { Check-Book $dest; [Console]::Write($dest); return }
        Check-Book $data.source
        $lock = [IO.File]::Open([IO.Path]::Combine($data.source,'moving.lock'),'OpenOrCreate','Write','None')
        $record = [IO.Path]::Combine($data.source,'location.download')
        $utf8 = [Text.UTF8Encoding]::new($false)

        # 比较文件本身而非名称或尺寸，固定占用约 2 MiB。旧版导出副本、跨卷移动和中断恢复均复用。
        function Same-Page([string] $a, [string] $b, [bool] $partial = $false) {
            $first = [IO.File]::OpenRead($a)
            try {
                $second = [IO.File]::OpenRead($b)
                try {
                    if ($second.Length -gt $first.Length -or
                        (!$partial -and $first.Length -ne $second.Length)) { return $false }
                    $x = [byte[]]::new(1048576)
                    $y = [byte[]]::new(1048576)
                    while (($n=$second.Read($y,0,$y.Length)) -gt 0) {
                        if ($first.Read($x,0,$n) -ne $n -or
                            ![Linq.Enumerable]::SequenceEqual($x,$y)) { return $false }
                    }
                    return $true
                } finally { $second.Dispose() }
            } finally { $first.Dispose() }
        }
        $files = @{}
        foreach ($file in [IO.DirectoryInfo]::new($data.source).GetFiles()) {
            if ($file.Name -cnotmatch '^([1-9][0-9]{0,4})(\.r)?\.(jpg|png|webp|gif)$') { continue }
            $page = [int]$Matches[1]
            if ($page -gt $data.count -or ($Matches[2] -and $files[$page])) { continue }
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

        if ($data.resume) {
            $target = $dest
            $id = $data.resume
            Check-Book $target
            if ([IO.File]::ReadAllText([IO.Path]::Combine($target,'.asv-hentai')) -cne $id) { exit 16 }
        } else {
            if ([IO.File]::Exists($record)) { exit 16 }
            if ($data.old) {
                # 旧版导出目录不能盲目认领；全部内容核对完之前绝不删除任何页。
                $target = [IO.Path]::GetFullPath($data.old)
                Check-Book $target
                if ([IO.Directory]::GetParent($target).FullName.TrimEnd('\') -ne $dest.TrimEnd('\') -or
                    $files.Count -ne $data.count) { exit 14 }
                foreach ($entry in $files.Values) {
                    $copy = [IO.Path]::Combine($target,$entry[1])
                    if (![IO.File]::Exists($copy) -or !(Same-Page $entry[0] $copy)) { exit 14 }
                }
            } else {
                # 名称保留编号和画质，不包含画廊令牌。重名只新建，不能占用已有目录。
                $title = ($data.title -replace '[\\/:*?"<>|\p{Cc}\p{Cf}]',' ').Trim().TrimEnd('.')
                $name = ($title + ' [' + $data.tag + ']').Trim()
                $target = [IO.Path]::Combine($dest, $name)
                for ($n = 2; [IO.Directory]::Exists($target) -or [IO.File]::Exists($target); $n++) {
                    $target = [IO.Path]::Combine($dest, ($name + ' (' + $n + ')'))
                }
                if ($target.Length -gt 225) { exit 15 }
                [void][IO.Directory]::CreateDirectory($target)
                Check-Book $target
            }
            $id = [Guid]::NewGuid().ToString('N')
            $marker = [IO.Path]::Combine($target,'.asv-hentai')
            $out = [IO.File]::Open($marker,'CreateNew','Write','None')
            try {
                $out.Write($utf8.GetBytes($id),0,32)
                $out.Flush($true)
            } finally { $out.Dispose() }
            [IO.File]::SetAttributes($marker,[IO.FileAttributes]::Hidden)
            # 第一页移动前原子提交目标位置。中断时只要记录还在，下次必定继续同一个目录。
            $tmpRecord = [IO.Path]::Combine($data.source, $id + '.tmp')
            [IO.File]::WriteAllText($tmpRecord, (ConvertTo-Json -Compress -InputObject @{id=$id;path=$target}), $utf8)
            [IO.File]::Move($tmpRecord,$record)
        }
        foreach ($entry in $files.Values) {
            $src = $entry[0]
            $file = [IO.Path]::Combine($target, $entry[1])
            if (![IO.File]::Exists($file)) {
                if ([IO.Path]::GetPathRoot($src) -eq [IO.Path]::GetPathRoot($file)) {
                    [IO.File]::Move($src, $file)
                    continue
                }
                # 跨卷中断后，只在确认已有字节全都相同时续写，不覆盖或删除外部文件。
                $part = [IO.Path]::Combine($target, $id.Substring(0,12) + '.' + $entry[1] + '.part')
                if ([IO.File]::Exists($part) -and !(Same-Page $src $part $true)) { exit 17 }
                $inputPage = [IO.File]::OpenRead($src)
                try {
                    $outputPage = [IO.File]::Open($part,'Append','Write','None')
                    try {
                        $inputPage.Position = $outputPage.Length
                        $inputPage.CopyTo($outputPage)
                        $outputPage.Flush($true)
                    } finally { $outputPage.Dispose() }
                } finally { $inputPage.Dispose() }
                if (!(Same-Page $src $part)) { exit 17 }
                [IO.File]::Move($part, $file)
            }
            if (!(Same-Page $src $file)) { exit 17 }
            # 只删除已确认目标完整、且来自私有书目目录的原页；不删除外部用户图片。
            [IO.File]::Delete($src)
        }
        $lock.Dispose()
        [Console]::Write($target)
    }"#;
    let result = exec(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-WindowStyle",
        "Hidden", "-Command", command, arg]);
    if result.code == 12 { throw "请选择本机磁盘或移动硬盘中的普通文件夹，不支持网络路径或目录链接"; }
    if result.code == 13 { throw "请选择插件私有数据目录以外的位置"; }
    if result.code == 14 { throw "旧版副本的路径或内容不一致，请选择旧副本的上级目录并核对文件。原件已保留。"; }
    if result.code == 15 { throw "下载路径过长，请选择更短的目录"; }
    if result.code == 16 { throw "下载位置已更改，请重新检查书目目录"; }
    if result.code == 17 { throw "目标文件冲突，原页已保留，请核对文件并重试"; }
    if !result.success || result.stdout_truncated { throw "无法完成文件夹操作，请检查写入权限、磁盘空间和 Windows PowerShell 可用性"; }
    if result.stdout == "" { return (); }
    local_path(result.stdout)
}

// 页面只能选择显示语言，不能自定义系统窗口提示、命令或磁盘路径。
fn folder_prompt(language, single) {
    if language == "en" {
        if single { return "Choose a folder for this gallery only. Your default download folder will stay the same."; }
        return "Choose the default ASV-Hentai download folder. Each gallery gets its own subfolder.";
    }
    if language == "ja" {
        if single { return "この作品だけの保存先を選択してください。既定の保存先は変更されません。"; }
        return "ASV-Hentai の既定の保存先を選択してください。作品ごとにサブフォルダーを作成します。";
    }
    if single { return "为这本书选择保存位置。默认下载文件夹不会改变。"; }
    "选择 ASV-Hentai 的默认下载文件夹。每本书保存到独立子目录。"
}

fn choose_download_dir(root, reset, language) {
    let path = "";
    if !reset {
        path = windows_folders(#{choose: true, prompt: folder_prompt(language, false),
            root: local_path(root), path: download_dir(root).path});
        if path == () { return (); }
    }
    fs_mkdir(root);
    fs_write(path_join(root, "download-dir.txt"), path);
    download_dir(root)
}

fn choose_book_dir(root, folder, language) {
    if bound(folder) { throw "本书已确定下载位置，不能重复选择"; }
    let path = windows_folders(#{choose: true, prompt: folder_prompt(language, true),
        root: local_path(root), path: download_dir(root).path});
    if path == () { return (); }
    if bound(folder) { throw "本书已在其他窗口开始下载"; }
    fs_mkdir(folder);
    fs_write(path_join(folder, "chosen.download"), path);
    #{path: path, custom: true}
}

fn prepare_book(root, folder, m, location) {
    if !positive(m.count) { throw "请检查书目页数"; }
    let ready = path_join(folder, "ready.download");
    if location != () && fs_exists(ready) && fs_read(ready) == location.id {
        return book_dir(folder, location);
    }
    let single = path_join(folder, "chosen.download");
    let private_marker = path_join(folder, "private.download");
    let old = path_join(folder, "export-dir.txt");
    let dir;
    if location != () {
        dir = #{path: location.path, custom: true};
    } else if fs_exists(single) {
        dir = #{path: local_path(fs_read(single)), custom: true};
    } else if m.migrate != true && (fs_exists(private_marker) || m.legacy == true || fs_exists(old)) {
        // 未绑定的旧任务或已绑定的私有任务不会被“以后下载到”设置悄悄移动。
        dir = #{custom: false};
    } else {
        dir = download_dir(root);
    }
    fs_mkdir(folder);
    if !dir.custom {
        if m.migrate == true { throw "请先选择下载目录，再移动已有任务"; }
        if !fs_exists(private_marker) { fs_write(private_marker, "private"); }
        return book_dir(folder, ());
    }
    let title = if type_of(m.title) == "string" { m.title } else { "" };
    title.truncate(64);
    let parts = m.prefix.split("-");
    // 仅新建时按当前语言命名，后续读取依据绑定记录，切换语言不改名或复制已下载的书。
    let quality = if m.language == "en" {
        if m.original { "Original" } else { "Standard" }
    } else if m.language == "ja" {
        if m.original { "オリジナル" } else { "標準" }
    } else if m.original { "原图" } else { "标准" };
    let tag = parts[0].to_upper() + "-" + parts[1] + " " + quality;
    let request = #{root: local_path(root), path: dir.path, source: local_path(folder),
        count: m.count, title: title, tag: tag};
    if location != () {
        request.resume = location.id;
    } else if m.migrate == true && fs_exists(old) {
        request.old = local_path(fs_read(old));
    }
    let path = windows_folders(request);
    let saved = binding(folder);
    if saved == () || saved.path != path { throw "未能确认本书的下载目录，请重试"; }
    fs_write(ready, saved.id);
    book_dir(folder, saved)
}

fn native_gallery(folder, m, external) {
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
    if m.dynamic == true && external { throw "自选目录中的未完成下载请用分段看图"; }
    if m.dynamic == true { return dynamic_gallery(folder, m, title); }
    let paths = [];
    let network = 0;
    let net = ();
    for i in 0..m.count {
        let n = m.start + i;
        let cached = page_file(folder, n, external);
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
    if m.op == "profile" { return reply(profile(m)); }
    if m.op == "openProfile" {
        let c = account(m);
        if c.ipb_member_id == () { throw "请先登录"; }
        // 用户主动打开系统浏览器。仅交付固定资料页地址，不含 Cookie 或回跳参数。
        return [#{action: "open_url", url: forum() + "?showuser=" + c.ipb_member_id}, reply(true)];
    }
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
        return reply(choose_download_dir(root, m.op == "resetDownloadDir", m.language));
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
    let source = path_join(book, if m.original { "original" } else { "normal" });
    if m.op == "chooseBookDir" { return reply(choose_book_dir(root, source, m.language)); }
    let location = binding(source);
    if m.op == "prepareBook" { return reply(prepare_book(root, source, m, location)); }
    let dir = book_dir(source, location);
    let folder = if dir.custom { dir.path } else { source };
    // 集中校验整个目录，避免每个 1 MiB 分块都执行外部进程。
    if dir.custom && m.op in ["scan", "openDir", "gallery"] {
        windows_folders(#{root: local_path(root), path: folder, verify: true});
    }
    if m.op == "bookDir" { return reply(dir); }
    if m.op == "openDir" { return reply(reveal_dir(dir)); }
    if m.op == "scan" { return reply(scan(folder, dir.custom)); }
    if !positive(m.page) { throw "页码应在 1 到 10000 之间"; }
    if m.op == "gallery" { return native_gallery(folder, m, dir.custom); }
    if m.op == "download" {
        return reply(store_page(folder, m, #{cookies: account(m), proxy: m.proxy}, dir.custom));
    }
    if m.op == "asset" || m.op == "chunk" {
        if dir.custom && m.op == "asset" { return reply(#{external:true}); }
        let file = page_file(folder, m.page, dir.custom);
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
