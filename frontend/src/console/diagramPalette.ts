/** Mermaid parses colours itself and requires resolved CSS values. */
export function darkDiagramPalette() {
  const theme = getComputedStyle(document.documentElement);
  const color = (role: string) => theme.getPropertyValue('--ui-' + role).trim();
  return {
    darkMode: true,
    background: color('canvas'),
    primaryColor: color('surface'),
    primaryTextColor: color('ink'),
    primaryBorderColor: color('accent'),
    lineColor: color('amber'),
    secondaryColor: color('raised'),
    tertiaryColor: color('active'),
    fontSize: '13px',
    clusterBkg: color('surface'),
    clusterBorder: color('accent'),
    nodeBorder: color('accent'),
    defaultLinkColor: color('amber'),
    titleColor: color('ink'),
    edgeLabelBackground: color('canvas'),
  };
}
