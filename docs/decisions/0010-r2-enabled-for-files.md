# ADR-010: R2 enabled for files

Status: Accepted · 29 Nov 2026 (amends ADR-004)

## Context
v1 stored no binaries; screenshots only became thumbnails in Firestore. v1.1 needs real attachments
(images, PDFs, documents) at $0.

## Decision
- **One private bucket**, `personalhub-files`:
  - Created with wrangler; no public access.
  - CORS allows `PUT/GET/HEAD` from the app origin and `http://localhost:3000`.
  - A bucket-scoped API token is set in Vercel env.
- **Uploads go straight from the browser** to R2 with presigned URLs (SigV4, no SDK; PUT 5 min,
  GET 10 min).
  - The server records `users/{uid}/files/{fileId}` as pending, then `HEAD`s the object on `complete`
    before marking it ready and linking `items.attachments`.
  - Object keys are server-chosen: `u/{uid}/{yyyy}/{mm}/{fileId}.{ext}`, plus `-thumb.webp` for images.
- **Compression runs client-side** in a Web Worker (OffscreenCanvas):
  - Photos are re-encoded as WebP at quality 0.85, at most 2560 px on the long edge.
  - PNGs get WebP at quality 0.92 only if SSIM is at least 0.98 on a 512 px crop; otherwise quality 1
    (lossless in Chromium).
  - GIF, SVG, PDF and documents are stored as-is.
  - The original is kept unless compression saves at least 10%.
  - Every image also gets a 480 px WebP thumbnail.
- **Deleting:**
  - Trash keeps files.
  - Purging an item calls `POST /api/files/purge-item`, which deletes the objects and the metadata.
  - Each deletion is audited.
- **Local dev and e2e** use an in-memory stand-in at `/api/dev/r2` (`R2_ENDPOINT`). It is ignored
  in production builds.

## Consequences
- Files never pass through Vercel (no 4.5 MB body limit, no function time).
- File metadata is server-written only (rules: owner read, no client writes).
- HEIC that the browser can't decode is uploaded as-is, and so keeps its EXIF data.
