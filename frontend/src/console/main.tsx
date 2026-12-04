// Load each workspace's styles with its own document entry.
if (/^\/teal(?:\/|$)/.test(window.location.pathname)) {
  // A failed font request must not reject the workspace's stylesheet preload.
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap';
  document.head.append(fonts);
  void import('./teal/entry');
} else {
  void import('./console-entry');
}
export {};
