# ADR-014: Help center as Markdown in the repo, shortcuts from one registry

Status: Accepted · 30 Nov 2026

## Context
v1.1 §7 asks for an in-app Help center "written as MDX in `content/help/`" with search, plus a shortcuts sheet "generated from the keybinding registry". Only a fixed list of new dependencies was pre-approved, and MDX (`@next/mdx` / `@mdx-js/*`) isn't on it. The topics are prose, tables and code. None needs interactive components.

## Decision
- **Content.** One Markdown file per topic in `apps/web/content/help/<slug>.md`. Titles, summaries, aliases and Settings links live in `lib/help/topics.ts`.
- **Rendering.** Rendered with the existing `react-markdown` + `remark-gfm` in a server component. All topic pages are statically generated at build time (`force-static`, `generateStaticParams`), so nothing reads the files at runtime on Vercel.
- **Search.** Every topic is split at `##` headings at build time, and MiniSearch (already a dependency) indexes the sections in the browser.
- **Keybinding registry.** `packages/shared/src/shortcuts.ts` is the single source for shortcut keys and help text. It feeds:
  - the `?` sheet
  - `G` navigation
  - the Inbox key handler
  - the Help "Keyboard shortcuts" topic (rendered from the registry, appended to its Markdown intro)
- **Guards.** Unit tests fail when:
  - a shortcut lacks help text, or keys clash
  - a topic and its file don't match
  - an alias or an in-app `/help/<topic>` link points nowhere

## Consequences
- No new dependencies, and Help is versioned and reviewed with the code it describes.
- Topics can't embed live components. A future need could still add MDX through an ADR update.
- Old or short links (`/help/search`, `/help/tasks`) are redirects, so renaming a topic needs an alias.
