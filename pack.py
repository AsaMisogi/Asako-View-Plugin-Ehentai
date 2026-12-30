"""白名单打包，避免把本机资料、开发依赖或临时试读图片带进插件。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import json
import subprocess
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parent
# 显式列出三语指南使用的示例图，不扫描截图目录，防止打入原图、个人配置或调试截图。
GUIDES = ('README.md', 'README.en.md', 'README.ja.md', 'WEB_LOGIN.md', 'CONTRIBUTING.md',
          'docs/images/library.png',
          *(f'docs/images/{feature}-{lang}.png'
            for lang in ('zh', 'ja', 'en')
            for feature in ('reader', 'login', 'favorites', 'filters', 'block', 'download')))
ASSETS = ('plugin.toml', 'main.rhai', 'index.html', 'eh.svg', 'boot.js', 'app.js', 'library.js',
          'i18n.js', 'messages.js', 'errors.js', 'tags.js',
          'search.js', 'search.css', 'favorites.js', 'favorites.css', 'rules.js',
          'ui.js', 'site.js', 'reader.js', 'style.css', 'reader.css', *GUIDES)


def build(output, prefix='', files=ASSETS):
    if len(files) > 512 or sum((ROOT / f).stat().st_size for f in files) > 16 << 20:
        raise ValueError('超过插件市场限制')
    with ZipFile(output, 'w', compression=ZIP_DEFLATED, compresslevel=9) as package:
        for name in files:
            path = ROOT / name
            if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                raise ValueError(f'资源必须是包内普通文件：{name}')
            package.write(path, prefix + name)


def verify(package, previous=None):
    # 各用例使用独立空目录。市场包只模拟私库的单层 ZIP，不访问 GitHub。
    work = ROOT / '.work/host'
    runner = work / 'target/debug/host.exe'
    if not runner.exists():
        raise SystemExit('请先运行 python tests/host.py')
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        market = Path(tmp) / 'market.zip'
        build(market, 'Asako-View-Plugin-Ehentai-main/', (*ASSETS, 'pack.py', '.gitignore',
              *(p.relative_to(ROOT).as_posix() for p in sorted((ROOT / 'tests').glob('*')) if p.is_file())))

        def run(path, mode, operations, *args, folder=None):
            messages = ''.join(json.dumps({'op': op}) + '\n' for op in operations)
            result = subprocess.run([runner, path, Path(tmp) / (folder or mode), 'handle', mode, *args],
                                    cwd=ROOT, input=messages, capture_output=True, encoding='utf8')
            if result.returncode:
                raise SystemExit(f'{mode} 安装失败：{result.stderr}')
            if folder is None:
                print(mode, result.stderr.strip())
            return [json.loads(line) for line in result.stdout.splitlines()]

        cases = [(package, 'local'), (market, 'market')]
        if previous:
            # 旧版来自本地 ZIP，分别验证原位导入和改用市场来源。
            cases.extend([(package, 'upgrade', previous), (market, 'market-upgrade', previous)])
        guest = [{'data': {'ex': False, 'loggedIn': False, 'member': ''}}]
        member = [{'data': {'ex': False, 'loggedIn': True, 'member': '314'}}]
        for path, mode, *args in cases:
            match run(path, mode, ('status', 'web_login', 'status'), *args):
                case [before, [{'action': 'web_login', 'session': 'forum'}], after] if before == after == guest:
                    continue
                case _:
                    raise SystemExit(f'{mode} 取消登录后会话校验失败')

        # 仅在隔离目录内提交合成会话；重启测试宿主验证安装包能恢复并清除会话。
        match run(package, 'commit-login', ('web_login', 'status'), folder='session'):
            case [[{'action': 'web_login', 'session': 'forum'}], status] if status == member:
                pass
            case _:
                raise SystemExit('安装包未保存合成登录会话')
        if run(package, 'local', ('status', 'logout', 'status'), folder='session') != [member, guest, guest]:
            raise SystemExit('安装包未恢复或清除合成登录会话')
        print('session save/restore/logout OK')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='离线验证本地和模拟市场 ZIP 的安装与登录动作')
    parser.add_argument('--upgrade-from', type=Path, help='额外验证从指定旧 ZIP 原位升级')
    args = parser.parse_args()
    manifest = tomllib.loads((ROOT / 'plugin.toml').read_text(encoding='utf8'))
    name = f"{manifest['name']}-{manifest['version']}.zip"
    if Path(name).name != name or ':' in name:
        raise ValueError('清单名称或版本错误')
    package = ROOT / name
    if args.upgrade_from:
        args.upgrade_from = args.upgrade_from.resolve(strict=True)
        if args.upgrade_from == package.resolve() or not args.upgrade_from.is_file():
            parser.error('请指定另一个已发布的旧版 ZIP')
    # 只在打包、校验全部成功后发布，失败时不覆盖已有 ZIP。
    work = ROOT / '.work'
    work.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        candidate = Path(tmp) / name
        build(candidate)
        if args.check or args.upgrade_from:
            verify(candidate, args.upgrade_from)
        candidate.replace(package)
    print(package.name, package.stat().st_size, 'bytes')
