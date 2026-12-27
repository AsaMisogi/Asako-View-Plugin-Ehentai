"""白名单打包，避免把本机资料、开发依赖或临时试读图片带进插件。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import json
import subprocess
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parent
ASSETS = ('plugin.toml', 'main.rhai', 'index.html', 'boot.js', 'app.js', 'library.js',
          'ui.js', 'site.js', 'reader.js', 'style.css', 'reader.css', 'README.md', 'WEB_LOGIN.md')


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
        cases = [(package, 'local'), (market, 'market')]
        if previous:
            cases.append((package, 'upgrade', previous))
        # 真正执行安装后的脚本，预约后取消登录，不弹窗、不提交账号。
        messages = '{"op":"status"}\n{"op":"web_login"}\n{"op":"status"}\n'
        guest = [{'data': {'ex': False, 'loggedIn': False, 'member': ''}}]
        for path, mode, *args in cases:
            result = subprocess.run([runner, path, Path(tmp) / mode, 'handle', mode, *args],
                                    cwd=ROOT, input=messages, capture_output=True, encoding='utf8')
            if result.returncode:
                raise SystemExit(f'{mode} 安装失败：{result.stderr}')
            match [json.loads(line) for line in result.stdout.splitlines()]:
                case [before, [{'action': 'web_login', 'session': 'forum'}], after] if before == after == guest:
                    print(mode, result.stderr.strip())
                case _:
                    raise SystemExit(f'{mode} 登录校验失败：{result.stdout}')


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
    build(package)
    if args.check or args.upgrade_from:
        verify(package, args.upgrade_from)
    print(package.name, package.stat().st_size, 'bytes')
