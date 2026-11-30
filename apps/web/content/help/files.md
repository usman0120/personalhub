By default PersonalHub stores no files, only links and text. To attach screenshots, photos and PDFs, connect Cloudflare R2 (free up to 10 GB, no credit card).

## Turn it on

1. The server needs R2 credentials (`STORAGE_DRIVER=r2` and the `R2_*` settings). If Settings › Storage says R2 isn't configured, that step is missing.
2. Settings › Storage › **Test connection** uploads, reads and deletes a tiny file.
3. Switch **Storage mode** to *Cloudflare R2*.

## Attaching files

- Open an item › **Attachments** › add files, or paste or drop an image into Quick capture.
- From the phone: share images from Gallery to the app.
- From the extension: take a screenshot of the page or a region.
- **Limits:** 25 MB per file and 20 files per item. Executables are refused.

## Compression

Images are compressed **on your device** before upload, and only when that helps:
- Photos become WebP at high quality.
- Screenshots and text stay sharp: a quality check (SSIM) rejects versions that would blur text.
- The toast shows what was saved ("Saved 2.1 MB → 380 KB").
- Tick **Original quality** to upload the file as it is.

Thumbnails are made for the Library grid. The same file is stored once even if you attach it to two items.

## Storage use

Settings › Storage shows the space used. You're warned at 80% of the free 10 GB. Deleting an item from Trash also deletes its files from R2.

## Privacy

Files are private. Each view uses a link that expires after a few minutes.
