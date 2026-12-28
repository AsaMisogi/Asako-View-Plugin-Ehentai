// WebView 就绪与模块依赖装载互不等待。先同步接住 init，避免启动参数或主题丢失。
window.ready = new Promise((resolve) => {
  const port = window.chrome?.webview;
  if (!port || !window.asako?.invoke) return resolve(null);
  // 自选强调色可能是浅黄或深蓝。保留宿主原色做底板/指示条，文字单独按
  // sRGB 相对亮度选前景；只在主题变动时计算，不在滚动或每个控件上取色。
  const rgb = (hex) =>
    hex
      .slice(1, 7)
      .match(/../g)
      .map((v) => parseInt(v, 16));
  function light(color) {
    const [r, g, b] = color.map((v) => {
      const x = v / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function accentText(root, palette) {
    const { accent, ink, surface, elevated, soft } = palette;
    if (!accent || !ink) return;
    const base = rgb(accent),
      text = rgb(ink);
    const levels = [surface, elevated, soft].filter(Boolean).map((v) => light(rgb(v)) + 0.05);
    root.style.setProperty('--on-accent', light(base) > 0.179 ? '#000' : '#fff');
    let color = base;
    for (let i = 1; i <= 10; i++) {
      const y = light(color) + 0.05;
      if (levels.every((v) => Math.max(y / v, v / y) >= 4.5)) break;
      color = base.map((v, j) => Math.round(v + ((text[j] - v) * i) / 10));
    }
    root.style.setProperty('--accent-ink', 'rgb(' + color.join(' ') + ')');
  }
  port.addEventListener('message', ({ data }) => {
    if (!['init', 'context'].includes(data.type)) return;
    window.asakoContext = data;
    const root = document.documentElement;
    for (const [key, value] of Object.entries(data.colors)) root.style.setProperty('--' + key, value);
    accentText(root, data.colors);
    const [r, g, b] = rgb(data.colors.surface);
    root.style.colorScheme = r * 0.3 + g * 0.59 + b * 0.11 < 128 ? 'dark' : 'light';
    if (data.type === 'init') resolve(data);
  });
});
