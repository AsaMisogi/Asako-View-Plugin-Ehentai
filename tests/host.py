# -*- coding: utf-8 -*-
"""在扩展的 .work 中离线编译 AsakoView 1.4.0 的运行时与安装逻辑，不加载用户配置。"""
from pathlib import Path
import shutil
import subprocess

here = Path(__file__).resolve().parents[1]
host = here.parent / 'Asako-View'
work = here / '.work/host'
(work / 'src').mkdir(exist_ok=True, parents=True)
shutil.copyfile(host / 'Cargo.lock', work / 'Cargo.lock')
(work / 'Cargo.toml').write_text('''[package]
name="host"
version="0.1.0"
edition="2024"
[dependencies]
asakoview-plugin={path="../../../Asako-View/crates/asakoview-plugin"}
anyhow="1"
serde_json="1"
semver="1"
toml="0.9"
tempfile="3"
zip={version="9.10",default-features=false,features=["deflate-flate2-zlib-rs"]}
[profile.dev]
debug=0
''', encoding='utf8')


def read(src):
    return (host / 'crates' / src).read_text(encoding='utf8')


def section(source, start, end):
    i = source.index(start)
    return source[i:source.index(end, i)]


# 复用宿主的路径、市场、解压和升级逻辑。私库只在本地模拟下载，
# 同时检查宿主生成的仓库地址和大小限制；不使用凭据或网络客户端。
market = read('asakoview-app/src/market.rs')
package = read('asakoview-app/src/market/package.rs')
version = read('asakoview-app/src/market/upgrade.rs')
storage = read('asakoview-core/src/storage.rs')
main = r'''
#![allow(dead_code)]
use std::{
    cmp::Ordering, collections::HashSet, io::{self, BufRead}, path::{PathBuf, Path},
    sync::atomic::AtomicBool, time::{Duration, Instant, SystemTime},
};
use asakoview_plugin::{
    Action, Catalog, Context, DynamicGallerySpec, GalleryPrefetch, GalleryReason, LoginCommitOutcome,
    LoginCookie, LoginLease, ProxyPlan, Script, manifest::Manifest,
};
use anyhow::{Result, ensure, Context as _};
use serde_json::{Value, json};

const REPO: &str = "AsaMisogi/Asako-View-Plugin-Ehentai";
fn tr(s: &str) -> &str { s }
fn sample(_: &str) -> (&str, &[(&str, &str)]) { unreachable!() }
fn client(_: u64) {}
fn fetch(_: &(), url: &str, limit: u64) -> Result<Vec<u8>> {
    ensure!(url == format!("https://codeload.github.com/{REPO}/zip/HEAD"));
    let bytes = std::fs::read(std::env::args().nth(1).context("缺少模拟市场包")?)?;
    ensure!(bytes.len() as u64 <= limit, "市场 ZIP 超限");
    Ok(bytes)
}
mod storage {
''' + section(storage, 'pub fn valid_component', 'fn options()') + '}\n'
main += section(market, 'const MAX:', 'type SampleFiles')
main += section(market, 'pub fn repository(', 'fn candidates(')
main += section(market, 'fn valid_path', 'pub fn examples')
main += section(version, 'fn version(', '#[derive(Debug)]')
main += 'mod package {\n' + section(package, 'use super::*;', '/// 记录用户第一次') + '}\n'
main += r'''
fn enable(cat: &mut Catalog) -> Result<()> {
    let plugin = &mut cat.installed[0].plugin;
    if plugin.pending {
        plugin.clear_pending()?;
        plugin.pending = false;
    }
    plugin.enabled = true;
    Ok(())
}

fn install(file: PathBuf, user: &Path, mode: &str, previous: Option<String>) -> Result<String> {
    use package::Source;
    let mut cat = Catalog::default();
    if mode == "upgrade" {
        // 验证已手动启用过的旧包被替换后，新包必须重新等待授权。
        let old = PathBuf::from(previous.context("缺少旧包")?).canonicalize()?;
        let (_stage, old) = package::prepare(Source::Zip(old), user)?;
        package::publish(old, user, &mut cat)?;
        enable(&mut cat)?;
    }
    let source = if mode == "market" {
        let repo = repository(REPO).context("市场仓库名无效")?;
        let (item, _) = parse(&repo, &std::fs::read("plugin.toml")?, false)?;
        for q in ["ASV-Hentai", "ehentai", "exhentai", "E-Hentai", "画廊", "漫画", "AsaMisogi 漫画"] {
            ensure!(item.matches(q), "市场关键词未命中：{q}");
        }
        Source::Market(item)
    } else {
        Source::Zip(file)
    };
    let (_stage, item) = package::prepare(source, user)?;
    let version = item.plugin.manifest.version.clone();
    if mode == "upgrade" {
        package::replace(item, user, &mut cat, 0)?;
    } else {
        package::publish(item, user, &mut cat)?;
    }
    Ok(version)
}

fn load(file: PathBuf, user: &Path, mode: &str, previous: Option<String>) -> Result<Catalog> {
    let plugins = user.join("plugins");
    let version = if file.extension().is_some_and(|s| s.eq_ignore_ascii_case("zip")) {
        Some(install(file, user, mode, previous)?)
    } else {
        // 单独 compile 不登记视图处理器和图集解析器。测试副本也必须加载真实清单。
        let dest = plugins.join("asako-ehentai");
        std::fs::create_dir_all(&dest)?;
        for name in ["plugin.toml", "index.html"] {
            std::fs::copy(name, dest.join(name))?;
        }
        std::fs::copy(file, dest.join("main.rhai"))?;
        None
    };
    let mut cat = Catalog::discover(&[plugins], &[]);
    if let Some(error) = cat.errors.first() {
        anyhow::bail!("{}", error.message);
    }
    ensure!(cat.installed.len() == 1);
    let p = &cat.installed[0].plugin;
    ensure!(p.manifest.id == "asako-ehentai" && !p.enabled);
    if let Some(version) = version {
        ensure!(p.pending && p.manifest.version == version);
        let origin = (mode == "market").then(|| format!("https://github.com/{REPO}"));
        ensure!(p.origin == origin);
        eprintln!("ZIP OK: {} {}", p.manifest.id, version);
    }
    enable(&mut cat)?;
    let (_, _, view) = cat.view("asako-ehentai/library").context("缺少书库视图")?;
    ensure!(view.handler.as_deref() == Some("handle"));
    Ok(cat)
}

fn with_proxy(mut value: Value, proxy: &ProxyPlan) -> Value {
    match proxy {
        ProxyPlan::Default => {}
        ProxyPlan::Direct => value["proxy"] = json!("direct"),
        ProxyPlan::Proxy(_) => value["proxy"] = json!("custom"),
    }
    value
}

// 仅由 CLI 的 commit-login 模式启用。输入消息不能指定凭据、域或有效期。
fn commit_fixture(lease: &LoginLease) -> Result<()> {
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH)?.as_secs() as i64;
    let batch = [("ipb_member_id", "314"), ("ipb_pass_hash", "fixtureOnly")].map(|(name, value)| {
        LoginCookie {
            name: name.into(), value: value.into(), domain: "forums.e-hentai.org".into(),
            path: "/".into(), secure: true, http_only: true, same_site: None,
            expires_at: Some(now + 3600),
        }
    });
    ensure!(lease.accepts(&batch) && !lease.accepts(&batch[..1]));
    let deadline = Instant::now() + Duration::from_secs(30);
    let result = lease.commit_login(&batch, deadline, &AtomicBool::default());
    ensure!(result == LoginCommitOutcome::Committed, "测试会话未提交：{result:?}");
    Ok(())
}

fn resolve(script: &Script, gallery: &DynamicGallerySpec, msg: &Value) -> Result<Value> {
    let page = msg["resolve"].as_u64().context("缺少页码")?;
    let reason = match msg["reason"].as_str().unwrap_or("visible") {
        "visible" => GalleryReason::Visible,
        "prefetch" => GalleryReason::Prefetch,
        "refresh" => GalleryReason::Refresh,
        _ => anyhow::bail!("无效的图集解析原因"),
    };
    // 仅报告图片来源和头名称，不输出签名路径、查询串、Cookie 或请求头值。
    Ok(match script.resolve_gallery_page(gallery, page.try_into()?, reason, Default::default()) {
        Ok(p) => json!([{
            "origin": p.url().origin().ascii_serialization(),
            "headers": p.headers().keys().collect::<Vec<_>>(), "expires_at": p.expires_at,
        }]),
        Err(e) => json!({"error":format!("{e:?}")}),
    })
}

fn run(script: &Script, entry: &str, dir: &str, message: Value, commit: bool,
       gallery: &mut Option<DynamicGallerySpec>) -> Result<Value> {
    if message.get("resolve").is_some() && message.get("op").is_none() {
        return resolve(script, gallery.as_ref().context("尚未打开动态图集")?, &message);
    }
    let ctx = Context {
        view_id:"library".into(), message, plugin_data_dir:dir.into(), ..Default::default()
    };
    // 宿主在脚本执行前记录会话版本。若脚本擅自清空会话，预约必须失败。
    let checkpoint = script.session_checkpoint();
    let mut out = Vec::new();
    for a in script.run(entry, ctx)? {
        out.push(match a {
            Action::Reply(data) => json!({"data":data}),
            Action::OpenGallery(paths, page) => json!({"local":paths, "page":page}),
            Action::OpenOnlineGallery(g) => json!({"online":g.pages.len(), "title":g.title, "page":g.page}),
            Action::OpenDynamicGallery(g) => {
                let prefetch = match g.prefetch() {
                    GalleryPrefetch::None => "none",
                    GalleryPrefetch::Next => "next",
                };
                let value = with_proxy(json!({
                    "dynamic":g.count(), "title":g.title(), "page":g.page(),
                    "session":g.session(), "prefetch":prefetch,
                }), g.proxy());
                *gallery = Some(g);
                value
            }
            Action::WebLogin(spec) => {
                let lease = script.prepare_login(dir, &spec, &checkpoint, None)?;
                if commit {
                    commit_fixture(&lease)?;
                } else {
                    ensure!(lease.cancel());
                }
                with_proxy(json!({
                    "action":"web_login", "url":spec.url().as_str(), "session":spec.session(),
                    "cookie_url":spec.cookie_url().as_str(), "required_cookies":spec.required_cookies(),
                    "allowed_origins":spec.allowed_origins(),
                }), spec.proxy())
            }
            _ => json!({"action":format!("{a:?}")}),
        });
    }
    Ok(Value::Array(out))
}

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let file = PathBuf::from(args.next().unwrap_or("main.rhai".into())).canonicalize()?;
    let dir = PathBuf::from(args.next().unwrap_or(".work/test-data".into()));
    std::fs::create_dir_all(&dir)?;
    let dir = dir.canonicalize()?;
    let entry = args.next().unwrap_or("handle".into());
    let mode = args.next().unwrap_or_default();
    let commit = mode == "commit-login";
    if commit {
        ensure!(dir.starts_with(Path::new(".work").canonicalize()?), "测试会话仅限 .work");
    }
    // Catalog 析构会撤销脚本会话，故必须保留至最后一条测试消息处理完毕。
    let root = tempfile::tempdir_in(&dir)?;
    let cat = load(file, root.path(), &mode, args.next())?;
    let script = cat.installed[0].script().context("插件缺少脚本")?;
    let dir = dir.display().to_string();
    let mut gallery = None;
    for line in io::stdin().lock().lines() {
        let message = serde_json::from_str(&line?)?;
        let out = run(script, &entry, &dir, message, commit, &mut gallery)
            .unwrap_or_else(|e| json!({"error": e.to_string()}));
        println!("{out}");
    }
    Ok(())
}
'''
(work / 'src/main.rs').write_text(main, encoding='utf8')
subprocess.run(['cargo', '+1.100.1', 'build', '--offline'], cwd=work, check=True)
