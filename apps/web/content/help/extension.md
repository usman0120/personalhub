The Chrome extension saves the page you're on, a selection, a link or a screenshot in one click.

## Install

1. Settings › Capture › **Download extension** and unzip it.
2. In Chrome open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder.
3. Pin it from the puzzle-piece menu.

The extension has the same ID in every Chrome profile, so you install it the same way everywhere.

## Connect

Click the extension › **Connect**. A hub tab opens; sign in if needed and press **Allow**. Allowing needs a fresh 2FA code if you use 2FA. The extension receives its own token and the tab closes. Each browser or profile appears in Settings › Security › **Connected apps**, where you can revoke it on its own.

## Use it

- **Popup**: title, note, area, tags, kind, and "Run AI". Shows your last 5 saves and the AI status after saving.
- **Right-click** a page, link, selection or image › *Save to PersonalHub*. *Save with note…* opens the popup ready to type.
- **Screenshot**: the visible tab or a dragged region. It's compressed and attached (needs [R2](/help/files)).
- **Shortcuts**:
  - `Alt+Shift+S` saves without the popup (the badge shows ✓)
  - `Alt+Shift+P` opens the popup
  - change them at `chrome://extensions/shortcuts`

## Offline queue

If a save fails (offline, server busy), it's queued and retried when the popup opens or Chrome starts. The badge shows how many are waiting.
