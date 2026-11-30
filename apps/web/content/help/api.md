Anything that can send an HTTP request can capture into your hub: scripts, automations, or the Android **HTTP Shortcuts** app.

## Create a token

Settings › Capture › **New token**. Give it a name and the `capture` scope. The token (`ph_…`) is shown **once**, so copy it somewhere safe. Revoke it any time from the same list, or from Settings › Security › Connected apps.

## Send a capture

`POST /api/capture` with `Authorization: Bearer <token>` and a JSON body. At least `url` or `text` is required.

```bash
curl -X POST https://<your-hub>/api/capture \
  -H "Authorization: Bearer ph_xxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"source":"api","url":"https://free-for.dev","note":"hosting list","tags":["hosting"]}'
```

| Field | Meaning |
|---|---|
| `source` | Always `"api"` for your own tools |
| `url` | The link to save |
| `text` | Free text; a URL inside it is detected |
| `title`, `note`, `selection` | Optional details |
| `kind` | `link`, `note` or `idea` |
| `areaId`, `tags` | Where to file it |
| `runAi` | Ask AI to process it (if AI is on) |

The response is `{ "ok": true, "data": { "itemId": "…", "duplicateOf": "…" } }`. `duplicateOf` is set when the URL was already saved; your note is added to that item instead.

## HTTP Shortcuts (Android)

1. Create a shortcut with method **POST** and URL `https://<your-hub>/api/capture`.
2. Add the header `Authorization: Bearer ph_…`.
3. Use the JSON body `{"source":"api","text":"{share_text}"}` and enable *Accept shared text*.
4. It now appears in the share sheet as an alternative to the installed app.

## Limits

Requests are rate-limited per account. On a limit you get a `RATE_LIMITED` error with `retryAfter` seconds.
