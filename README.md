# Env Switcher

Brave/Chrome extension that opens the same page on another environment, keeping the path, query and hash.

```
https://staging.example.com/blog/2024/hello-world?ref=home#comments
                        ⇅
http://localhost:3000/blog/2024/hello-world?ref=home#comments
```

## Install (Brave)

1. Open `brave://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and select this `env-switcher/` folder.
3. Pin the extension to the toolbar (puzzle icon → pin).

After changing the code, click **Reload** on the extension card.

## Set up

The extension starts with no environments. The settings page opens on first install; later, open it with **Settings** in the popup or right-click the icon → **Options**.

1. Click **Add group** and name it after your app.
2. For every environment, enter a label (e.g. `Local`), the origin (protocol, host and port, e.g. `http://localhost:3000`) and an optional short tag of up to 4 characters.
3. Click **Save**.

A **group** is a set of origins that serve the same app. The order of environments sets the popup order and the cycle for the "next environment" shortcut. Settings are stored in `chrome.storage.sync`.

### Share settings as JSON

Instead of filling in the form, you can paste JSON under **Share & backup**:

- **Copy JSON** copies your settings to the clipboard, ready to send to a teammate.
- **Paste JSON** opens a box for JSON you received. **Add groups** appends them to yours; **Replace all groups** swaps yours out.
- **Export file** / **Import file** do the same with a `.json` file. An import replaces all groups.

Nothing is stored until you click **Save**. The box accepts a full export, a list of groups, or a single group:

```json
{
  "groups": [
    {
      "name": "My Blog",
      "envs": [
        { "label": "Local", "origin": "http://localhost:3000", "short": "LOC" },
        { "label": "Staging", "origin": "https://staging.example.com", "short": "STG" }
      ]
    }
  ]
}
```

`short` (the tag, up to 4 characters) is optional. A full export also has `"openInNewTab": true|false`.

## Use

| Where | How |
|---|---|
| Popup | Click the icon, then an environment. `1`–`9` pick by number. Cmd/Ctrl-click or middle-click opens a new tab. |
| Shortcut | `Alt+Shift+L` switches to the next environment in the group. |
| Right-click on a page | "Open this page on *label*". |
| Right-click on a link | "Open link on *label*", in a new tab. Works on links in Slack, Linear, etc. |

When there is nowhere to switch to, the icon briefly shows a red `?`.

"Open on Local" and "Open on Staging" go to the environment labeled `Local` / `Staging` in the current group. They have no default keys; set them at `brave://extensions/shortcuts`.

## Permissions

`activeTab`, `storage`, `contextMenus`. The extension can't read any site; it only sees the active tab's URL when you click the icon, press a shortcut or use the right-click menu.

## Tests

```sh
npm test
```

Unit tests cover the URL rewriting and settings validation (`lib/`). The popup, options page and background script need a manual check in the browser.
