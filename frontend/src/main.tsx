if (["/docs", "/guide", "/blog", "/changelog"].includes(window.location.pathname.replace(/\/$/, ""))) {
  void import("./legacy-entry");
} else {
  void import("./console/main");
}
