Type into Quick capture (the box on Home, or press `N` anywhere) and press Enter. The first word decides what you create; tokens anywhere in the text add details.

## What you create

| Start with | Creates | Example |
|---|---|---|
| a URL | Link | `https://free-for.dev #hosting` |
| `todo:` or `[]` | Task | `todo: submit report fri 5pm !1` |
| `idea:` | Idea | `idea: a study timer for exam week` |
| `note:` or anything else | Note | `note: call notes from the interview` |

A URL anywhere in a note turns it into a link; the rest of the text becomes the title.

## Tokens for links, notes and ideas

| Token | Meaning | Example |
|---|---|---|
| `#word` | Add a tag | `#career #remote` |
| `@word` | Put it in an area (matched by name) | `@study` |

## Tokens for tasks

| Token | Meaning | Example |
|---|---|---|
| a date or time | Due date (natural language) | `fri 5pm`, `tomorrow`, `next week`, `12 Dec` |
| `!1`, `!2`, `!3` | Priority (1 = high) | `!1` |
| `!remind` | Reminder at a time | `!remind 9am`, `!remind tomorrow 8pm` |
| `#word` | Link the task to a project with that name | `#PersonalHub` |
| `@word` | Area | `@study` |

- A due date **with a time** also sets a reminder at that time.
- `!remind` with no time on a dated task reminds you at 09:00 that day.

## Examples

```
todo: submit proposal fri 5pm !1 #PersonalHub
[] renew passport next month @personal
todo: call the bank !remind 9am tomorrow
idea: browser extension that saves job posts #career
https://www.youtube.com/watch?v=… #learning @dev-resources
```

## Other ways to capture

- **Paste or drop** an image or PDF into Quick capture to attach it (needs [R2 files](/help/files)).
- **Share** from any Android app: see [Mobile](/help/mobile).
- **Chrome extension**: see [Extension](/help/extension).
- **Scripts and automations**: see [Capture API](/help/api).

The same link is never saved twice: a second capture of a URL you already have adds your note to the existing item. After a Quick capture, if AI finds something very similar by meaning, a toast offers **Open** or **Remove new**.
