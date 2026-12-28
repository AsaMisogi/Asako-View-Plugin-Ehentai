// 只翻译插件明确标记的界面文案。书名、标签、评论、收藏夹名、路径及搜索语法
// 是用户/站点数据，不检查 DOM、不修改其内容。中文原文同时是键和缺失时的回退。
let language = 'zh';
export const locale = () => language;
export const htmlLocale = () => (language === 'zh' ? 'zh-CN' : language);

// 界面语言与搜索的 language: 条件无关。WebView2 的浏览器语言默认来自
// Windows；老环境没有提供时，才用宿主给出的界面语言。其它语种回退英文。
export function setLanguage(
  mode,
  system = globalThis.navigator?.language,
  host = globalThis.asakoContext?.language,
) {
  const tag = ['zh', 'ja', 'en'].includes(mode) ? mode : system || host || 'zh';
  const code = String(tag).toLowerCase().split(/[-_]/)[0];
  language = code === 'zh' || code === 'ja' ? code : 'en';
  if (globalThis.document?.documentElement) document.documentElement.lang = htmlLocale();
  return language;
}

// 每个功能各自维护 [English, 日本語]。位置参数允许语序变化，参数仅替换一次，
// 即使书名中含有 {0} 或 $& 也不会被再次解释。
export function translator(messages) {
  return (key, ...args) => {
    const variants = language === 'zh' ? null : messages[key];
    const pattern = variants?.[language === 'en' ? 0 : 1] ?? key;
    return args.length
      ? pattern.replace(/\{(\d+)\}/g, (s, i) => (i < args.length ? String(args[i]) : s))
      : pattern;
  };
}
