// Redirect saved teal URLs into the main workspace.
if (/^\/teal(?:\/|$)/.test(window.location.pathname)) {
  const path = window.location.pathname.replace(/^\/teal/, '') || '/';
  window.location.replace(path + window.location.search + window.location.hash);
} else {
  void import('./console-entry');
}
export {};
