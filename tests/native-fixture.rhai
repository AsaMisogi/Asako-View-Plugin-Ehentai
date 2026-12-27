// 仅在测试副本中替换网络和会话函数；真实 Rhai 引擎、图集动作解析和文件 IO 不变。
// test_folder() 由用例指定，模拟论坛会话只含虚构字段，与用户会话完全隔离。
fn fake_session_cookie(name, url) {
    if name != "forum" || url != forum() { throw "会话范围错误"; }
    let path = path_join(test_folder(), "session.txt");
    if !fs_exists(path) { return ""; }
    fs_read(path)
}

fn fake_session_clear(name) {
    if name != "forum" { throw "清除了别的会话"; }
    fs_write(path_join(test_folder(), "session.txt"), "");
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

fn fake_request(o) {
    if o.url == forum() + "?act=Login&CODE=01" { return fake_login(o); }
    if o.url.starts_with(forum()) { throw "不应发送其他论坛请求"; }
    let a = address(o.url);
    if a.host != "exhentai.org" && o.headers.Cookie.contains("igneous") { throw "跨站发送了 igneous"; }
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
