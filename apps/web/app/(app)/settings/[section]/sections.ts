export const SETTINGS_SECTIONS = ["general", "areas", "tags", "rules", "ai", "capture", "storage", "notifications", "security", "data"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
export const isSettingsSection = (s: string): s is SettingsSection => (SETTINGS_SECTIONS as readonly string[]).includes(s);
