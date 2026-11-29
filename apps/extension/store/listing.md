# PersonalHub Capture — store listing (prepared for an optional Unlisted publish)

**Name:** PersonalHub Capture
**Short description (≤132 chars):** Save pages, links, notes and screenshots to your private PersonalHub in one click.
**Category:** Productivity · **Visibility:** Unlisted · **Language:** English

## Description
PersonalHub Capture is the browser companion to your own PersonalHub (a private, single-owner hub).

- Save the current page with one click or Alt+Shift+S
- Right-click: save a link, a selection as a note, an image link, or "Save with note…"
- Screenshot the visible area or a region you select; it's compressed in the browser before upload
- Offline queue: saves made offline are sent automatically later
- Duplicate warning and your 5 most recent saves in the popup

Connect once per browser: press Connect, approve on your hub, done. The extension keeps a scoped token
that can only capture and upload; you can revoke it from your hub at any time.

## Permissions justification
- `activeTab`, `scripting`: read the title, selection and description of the tab you save, only when you click.
- `contextMenus`: the right-click save actions.
- `storage`: the capture token, your offline queue and recent saves, on this device only.
- `tabs` (optional, requested when used): "Save all tabs in window".
- Host permission for your hub's origin only.

## Assets to add before submitting
- Icons: `public/icons/128.png` (store icon), 16/48 in the package
- Screenshots 1280×800: popup on a page, context menu, connect page, screenshot region select
- Privacy policy URL: host `privacy.md` (e.g. as a page in the hub) and paste its URL
