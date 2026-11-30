/**
 * The keybinding registry (v1.1 §7). The shortcuts sheet, the Help center and the Inbox key handler
 * all read from here, so a shortcut can't exist without help text (a unit test enforces it).
 */
export interface Shortcut {
  id: string;
  scope: "global" | "go" | "inbox" | "library" | "extension";
  /** Keys as shown to the user, e.g. ["Ctrl", "K"] or ["G", "I"]. */
  keys: string[];
  /** One-line help text shown in the sheet and the Help center. */
  help: string;
  /** For `go`: where it navigates. For `inbox`: the lower-case key the handler listens for. */
  href?: string;
  key?: string;
}

export const SHORTCUT_SCOPES: Record<Shortcut["scope"], string> = {
  global: "Anywhere",
  go: "Go to (press G, then the letter)",
  inbox: "Inbox",
  library: "Library",
  extension: "Chrome extension",
};

export const SHORTCUTS: Shortcut[] = [
  { id: "palette", scope: "global", keys: ["Ctrl", "K"], help: "Search everything and run commands" },
  { id: "capture", scope: "global", keys: ["N"], help: "Quick capture" },
  { id: "sheet", scope: "global", keys: ["?"], help: "Show this list of shortcuts" },

  { id: "go-home", scope: "go", keys: ["G", "H"], key: "h", href: "/", help: "Go to Home" },
  { id: "go-inbox", scope: "go", keys: ["G", "I"], key: "i", href: "/inbox", help: "Go to Inbox" },
  { id: "go-library", scope: "go", keys: ["G", "L"], key: "l", href: "/library", help: "Go to Library" },
  { id: "go-projects", scope: "go", keys: ["G", "P"], key: "p", href: "/projects", help: "Go to Projects" },
  { id: "go-tasks", scope: "go", keys: ["G", "T"], key: "t", href: "/tasks", help: "Go to Tasks" },
  { id: "go-opportunities", scope: "go", keys: ["G", "O"], key: "o", href: "/opportunities", help: "Go to Opportunities" },
  { id: "go-assistant", scope: "go", keys: ["G", "A"], key: "a", href: "/assistant", help: "Go to Assistant" },
  { id: "go-review", scope: "go", keys: ["G", "R"], key: "r", href: "/review", help: "Go to Weekly review" },
  { id: "go-settings", scope: "go", keys: ["G", "S"], key: "s", href: "/settings/general", help: "Go to Settings" },
  { id: "go-help", scope: "go", keys: ["G", "?"], key: "?", href: "/help", help: "Go to Help" },

  { id: "inbox-next", scope: "inbox", keys: ["J"], key: "j", help: "Next item" },
  { id: "inbox-down", scope: "inbox", keys: ["↓"], key: "arrowdown", help: "Next item" },
  { id: "inbox-up", scope: "inbox", keys: ["↑"], key: "arrowup", help: "Previous item" },
  { id: "inbox-open", scope: "inbox", keys: ["E"], key: "e", help: "Open the item" },
  { id: "inbox-select", scope: "inbox", keys: ["X"], key: "x", help: "Select the item (for bulk actions)" },
  { id: "inbox-clear", scope: "inbox", keys: ["Esc"], key: "escape", help: "Clear the selection" },
  { id: "inbox-keep", scope: "inbox", keys: ["K"], key: "k", help: "Keep: move to the Library" },
  { id: "inbox-accept", scope: "inbox", keys: ["A"], key: "a", help: "Accept the AI suggestion and keep" },
  { id: "inbox-archive", scope: "inbox", keys: ["R"], key: "r", help: "Archive" },
  { id: "inbox-delete", scope: "inbox", keys: ["D"], key: "d", help: "Delete (to Trash, with Undo)" },
  { id: "inbox-ai", scope: "inbox", keys: ["S"], key: "s", help: "Ask AI for a suggestion" },

  { id: "library-range", scope: "library", keys: ["Shift", "Click"], help: "Select a range of items" },
  { id: "library-ops", scope: "library", keys: ["tag:", "type:", "has:files"], help: "Search operators (see Library help)" },

  { id: "ext-save", scope: "extension", keys: ["Alt", "Shift", "S"], help: "Save the current page without opening the popup" },
  { id: "ext-popup", scope: "extension", keys: ["Alt", "Shift", "P"], help: "Open the extension popup" },
];

export type InboxShortcutId = Extract<(typeof SHORTCUTS)[number]["id"], `inbox-${string}`>;

export const shortcutsIn = (scope: Shortcut["scope"]) => SHORTCUTS.filter((s) => s.scope === scope);
