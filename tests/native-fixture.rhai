// 仅在测试副本中替换网络和会话函数；真实 Rhai 引擎、图集动作解析和文件 IO 不变。
// test_folder() 由用例指定，模拟论坛会话只含虚构字段，与用户会话完全隔离。
fn fake_session_cookie(name, url) {
    let path = path_join(test_folder(), "session.txt");
    if name == "forum" {
        if url != forum() { throw "会话范围错误"; }
    } else {
        let a = address(url);
        if a.path != "favorites.php" { throw "不应在其他路径读取收藏会话"; }
        path = fake_pref_path(name, a.host);
    }
    if !fs_exists(path) { return ""; }
    fs_read(path)
}

fn fake_pref_path(name, host) {
    if !(name in ["favorites-314", "favorites-789"]) || !is_main(host) { throw "偏好会话范围错误"; }
    path_join(test_folder(), name + "-" + host + ".txt")
}

fn fake_session_clear(name) {
    if name == "forum" {
        fs_write(path_join(test_folder(), "session.txt"), "");
    } else {
        for host in ["e-hentai.org", "exhentai.org"] {
            let path = fake_pref_path(name, host);
            if fs_exists(path) { fs_remove(path); }
        }
    }
}

fn fake_login(o) {
    fs_append(path_join(test_folder(), "calls.txt"), "POST\n");
    if o.method != "POST" || o.session != "forum" || o.headers.Origin != "https://forums.e-hentai.org"
        || o.headers.Referer != forum() + "?act=Login&CODE=00" || o.form.referer != forum() + "?"
        || o.form.b != "" || o.form.bt != "" || o.form.CookieDate != 365 || o.form.PassWord != "fixture & 测试" {
        throw "未按约定提交登录表单";
    }
    if fake_session_cookie("forum", forum()) != "" { throw "旧会话未清除"; }
    let path = path_join(test_folder(), "session.txt");
    // 即使错误响应也模拟收到 Set-Cookie，确保失败时既不会误报成功，也不会遗留登录状态。
    fs_write(path, "ipb_member_id=314; ipb_pass_hash=fixtureOnly; igneous=ignore");
    switch o.form.UserName {
        "success" => #{status: 302, body: "", redirect_url: "https://elsewhere.invalid/"},
        "via-proxy" => {
            if o.proxy != "direct" { throw "代理参数丢失"; }
            #{status: 200, body: "Welcome"}
        },
        "forbidden" => #{status: 403, body: ""},
        "wait" => #{status: 503, body: "<title>Just a Moment...</title>"},
        "header" => #{status: 200, headers: #{"cf-mitigated": "challenge"}, body: ""},
        "challenge" => #{status: 200, body: "<form id='challenge-form'></form>"},
        "captcha" => #{status: 200, body: "The captcha was not entered correctly"},
        "limit" => #{status: 429, body: "Just a moment"},
        "incorrect" => #{status: 200, body: "The username or password was incorrect."},
        "network" => { throw "模拟传输失败"; },
        "expired" => {
            fs_write(path, "ipb_member_id=314; ipb_pass_hash=deleted");
            #{status: 200, body: ""}
        },
        _ => { throw "未定义的登录情景"; }
    }
}

// 只记录请求次数和是否捕获，断言 Cookie 正确后返回不含它们的站点内容。
fn fake_favorites(o, host) {
    let capture = o.capture_session != ();
    let cookie = o.headers.Cookie;
    let base = site(host == "exhentai.org") + "/favorites.php";
    if o.session != () || o.method != () { throw "收藏请求不应自动带入会话或提交表单"; }
    fs_append(path_join(test_folder(), "favorites.log"), if capture { "capture\n" } else { "plain\n" });
    if capture {
        let name = o.capture_session;
        let id = if cookie.contains("ipb_member_id=789") { "789" } else { "314" };
        if name != "favorites-" + id || !cookie.contains("ipb_pass_hash=fixtureOnly")
            || cookie.contains("ignore") || cookie.contains("intruder") {
            throw "身份或站点会话不符";
        }
        let file = fake_pref_path(name, host);
        if fs_exists(file) {
            if !cookie.contains("sk=" + host) || !cookie.contains("sp=sort")
                || !cookie.contains("sl=1") || !cookie.contains("uconfig=one%20two==") {
                throw "没有带入当前站点已更新的偏好";
            }
        } else if cookie.contains("sk=") { throw "收到了其他站点或账号的偏好"; }
        if o.url.contains("inline_set=") {
            fs_write(file, "sk=" + host + "; sp=sort; sl=1; uconfig=one%20two==; ipb_pass_hash=intruder; ipb_member_id=999; igneous=intruder; other=intruder; star=intruder");
        }
    } else if cookie.contains("sp=sort") || cookie.contains("sk=") { throw "不应使用捕获过的站点偏好"; }
    if o.url.contains("inline_set=") {
        if o.url.contains("f_search=foreign") { return #{status:302,redirect_url:site(true) + "/favorites.php"}; }
        if o.url.contains("f_search=other") { return #{status:302,redirect_url:site(false) + "/home.php"}; }
        if o.url.contains("f_search=switch") {
            fs_write(path_join(test_folder(), "session.txt"), "ipb_member_id=789; ipb_pass_hash=fixtureOnly");
        }
        return #{status:302, redirect_url:base};
    }
    if o.url == base + "?favcat=0&f_search=a%26b+%E6%98%A5" { return #{status:200,body:"filtered"}; }
    if o.url == base && cookie.contains("sp=manual") { return #{status:200,body:"manual"}; }
    if o.url == base && cookie.contains("sp=sort") { return #{status:200,body:"sorted"}; }
    if o.url == base { return #{status:200,body:"default"}; }
    throw "收藏夹或查询条件有误";
}

// 重放匿名探测的 403 / 302 以及合成的已登录响应，不接入任何真实会话。
fn fake_account_response(file) {
    let body = fs_read(path_join(test_folder(), file));
    switch body {
        "challenge" => #{status:403,headers:#{"cf-mitigated":"challenge"},body:"<title>Just a moment...</title>"},
        "header-only" => #{status:200,headers:#{"cf-mitigated":"challenge"},body:"privateBody"},
        "forbidden" => #{status:403,body:"privateBody"},
        "throttle" => #{status:429,body:"privateBody"},
        "offline" => { throw "HTTPS 请求超时"; },
        "bounce" => #{status:302,redirect_url:site(false)+"/bounce_login.php?b=privateBody",body:""},
        "foreign" => #{status:302,redirect_url:"https://elsewhere.invalid/?showuser=314",body:""},
        "other" => #{status:302,redirect_url:forum()+"?showuser=3140",body:""},
        "same" => #{status:302,redirect_url:forum()+"?view=full&showuser=314",body:""},
        _ => #{status:200,body:body}
    }
}

fn fake_request(o) {
    if o.url == forum() + "?act=Login&CODE=01" { return fake_login(o); }
    // 资料请求只能从当前账号派生，不接受改址、自动会话、表单或额外 Cookie。
    if o.url.starts_with(forum() + "?showuser=") || o.url == forum() + "?view=full&showuser=314" {
        if !(o.url in [forum() + "?showuser=314", forum() + "?view=full&showuser=314"]) || o.proxy != "direct" || o.session != ()
            || o.capture_session != () || o.form != () || o.method != ()
            || o.headers["User-Agent"] != "ASV-Hentai/1.7.0"
            || o.headers.Cookie != "ipb_member_id=314; ipb_pass_hash=fixtureOnly" {
            throw "资料请求越界";
        }
        fs_append(path_join(test_folder(), "calls.txt"), "profile\n");
        if o.url.contains("view=full") { return #{status:200,body:"<div id='profilename'><b>朝日</b></div>"}; }
        return fake_account_response("profile.html");
    }
    if o.url == site(false) + "/home.php" {
        if o.proxy != "direct" || o.session != () || o.capture_session != () || o.form != () || o.method != ()
            || o.headers["User-Agent"] != "ASV-Hentai/1.7.0"
            || o.headers.Cookie != "nw=1; datatags=1; ipb_member_id=314; ipb_pass_hash=fixtureOnly" {
            throw "配额请求越界";
        }
        fs_append(path_join(test_folder(), "calls.txt"), "home\n");
        return fake_account_response("home.html");
    }
    if o.url.starts_with(forum()) { throw "不应发送其他论坛请求"; }
    let a = address(o.url);
    if a.host != "exhentai.org" && o.headers.Cookie.contains("igneous") { throw "跨站发送了 igneous"; }
    if a.path == "favorites.php" { return fake_favorites(o, a.host); }
    if o.capture_session != () || o.headers.Cookie.contains("sp=sort") { throw "偏好超出收藏列表范围"; }
    if a.path.starts_with("g/") {
        return #{status:200,body:"<script>var apikey = \"notARealKey\";</script><p>春</p><script src='x'></script>"};
    }
    if a.path == "gallerypopups.php" {
        return #{status:200,body:"<script>window.close()</script>"};
    }
    if a.path == "gallerytorrents.php" {
        return #{status:200,body:"<a href='https://ehtracker.org/get/private/0011223344556677889900112233445566778899.torrent'>春</a>"};
    }
    if a.path == "api.php" {
        if o.json.method == "gdata" {
            if o.json.len() != 3 || o.json.namespace != 1 || o.json.gidlist.len() > 25 { throw "批查询参数越界"; }
            return #{status: 200, body: "metadata"};
        }
        if o.json.apiuid != 314 || o.json.apikey != "notARealKey" { throw "未使用本机凭据"; }
        return #{status:200, body:"{\"rating_cnt\":4}"};
    }
    if a.path == "fullimg.php" && o.method == "HEAD" {
        if !o.headers.Cookie.contains("ipb_member_id=314") { throw "原图入口未登录"; }
        return #{status:302, redirect_url:"https://cdn.hath.network:9999/first.png?signature=private"};
    }
    if a.path.starts_with("s/") {
        let body = "<img src='ignored'><img\nsrc=\"https://cdn.hath.network:1234/first.gif?x=1&amp;y=2\" id='img'>";
        body += "<a href=\"/fullimg.php?gid=123&amp;page=1\">原图</a><a onclick=\"return nl('ABC-123')\">换线</a>";
        if a.path.ends_with("-5") { body = "<img id='img' src='https://ehgt.org/g/509.gif'>"; }
        if a.path.ends_with("-6") { body = "<img id='img' src='https://ehgt.org.attacker.example/bad'>"; }
        if a.path.ends_with("-7") && !o.url.ends_with("?nl=ABC-123") {
            body = "<a onclick=\"return nl('ABC-123')\">换线</a>";
        }
        if a.path.ends_with("-8") { body = "<img id='img' src='https://ehgt.org/bad'>"; }
        return #{status:200,body:body};
    }
    throw "未定义的测试路径";
}

fn fake_download(o, path) {
    if o.headers.Cookie != () { throw "向图片节点发送了用户信息"; }
    if o.url.ends_with("/bad") { fs_write(path,"<p>请登录并重试</p>"); return 24; }
    if !(o.url.ends_with("/first.gif?x=1&y=2") || o.url.ends_with("/first.png?signature=private")) {
        throw "地址不匹配";
    }
    if fs_exists(path) { throw "重复下载"; }
    fs_write(path, "GIF89a012345");
    12
}
