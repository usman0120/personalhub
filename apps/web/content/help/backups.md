Your data is yours: bring it in, get it out, and undo mistakes.

## Import

Import (sidebar or Settings › Data) accepts:
- **Chrome, Edge or Firefox bookmarks** (HTML export). Folders become tags.
- **URL lists** (.txt, one per line)
- **CSV** (url, title, folder, date)
- **PersonalHub backups** (.zip)

You see a preview with duplicates already skipped. Imported items land in the Inbox for keyboard triage. Optionally, check for dead links or let AI organise them in the background.

## Export

Settings › Data › **Export ZIP** downloads everything as:
- JSON (for restoring)
- Markdown (one file per item)
- CSV

It never includes AI keys or tokens.

## Automatic backups

With [R2](/help/files) configured, every Sunday the daily run saves a compressed backup to your private bucket and keeps the last 8. Home shows "Last backup: Sunday". In Settings › Data › **Automatic backups**:
- **Back up now** makes one immediately.
- **Preview restore** downloads one and shows what a restore would do.

## Restore

Restoring from a backup (R2 or a ZIP on the Import page) always starts with a **dry run**. It shows, per collection, how many items are new and how many would be overwritten. Nothing changes until you press **Restore**, and nothing is ever deleted by a restore.

## Trash

Deleted items go to Trash and are removed for good after **30 days**, along with their files. Every delete also has an **Undo** in its toast. Restore from Trash any time before then.

## Delete everything

Settings › Data › **Delete all data** removes your whole hub. You have to type `DELETE` and confirm with 2FA. Export first.
