// WebView 就绪与模块依赖装载互不等待。先同步接住 init，避免启动参数或主题丢失。
window.ready = new Promise((resolve) => {
  const port = window.chrome?.webview;
  if (!port || !window.asako?.invoke) return resolve(null);
  port.addEventListener('message', ({ data }) => {
    if (!['init', 'context'].includes(data.type)) return;
    window.asakoContext = data;
    const root = document.documentElement;
    for (const [key, value] of Object.entries(data.colors)) root.style.setProperty('--' + key, value);
    const [r, g, b] = data.colors.surface
      .slice(1)
      .match(/../g)
      .map((hex) => parseInt(hex, 16));
    root.style.colorScheme = r * 0.3 + g * 0.59 + b * 0.11 < 128 ? 'dark' : 'light';
    if (data.type === 'init') resolve(data);
  });
});
