/** Opens `url` in place of `tab`, or in a new tab right next to it. */
export function openUrl(tab, url, { newTab = false } = {}) {
  if (newTab || tab?.id == null) {
    const placement = tab?.id != null ? { index: tab.index + 1, openerTabId: tab.id } : {};
    return chrome.tabs.create({ url, ...placement });
  }
  return chrome.tabs.update(tab.id, { url });
}
