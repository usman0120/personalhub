Rules sort captures instantly and predictably, before any AI. Set them up once in Settings › Rules.

## How a rule works

A rule has **conditions** (match all or any) and **actions**. Rules run in order on every capture, and later rules can override single values like the area. Tags from all matching rules are combined.

**Condition fields:**
- domain
- url
- title
- text
- platform (YouTube, Instagram, LinkedIn…)
- kind
- source (web, share, extension, api, import)

**Operators:**
- equals
- contains
- starts with
- ends with
- is one of

A domain "equals" also matches subdomains.

**Actions:**
- set the area
- add tags
- set the kind
- move straight to the Library (skip the Inbox)
- link to a project
- run AI

## Examples

| Rule | Conditions | Actions |
|---|---|---|
| Dev resources | domain is one of `github.com, dev.to, free-for.dev` | area Dev Resources, tag `dev` |
| Job posts | url contains `/jobs/` or title contains `internship` | kind Opportunity, area Career |
| Lectures | platform equals YouTube and title contains `lecture` | area Study, tag `lecture` |

## Tips

- Each rule shows how many items it has matched and when it last did, so you can spot dead rules.
- Rules use simple text matching, not regular expressions. This keeps them fast and safe.
- Prefer rules for anything predictable; leave the fuzzy cases to [AI](/help/ai).
