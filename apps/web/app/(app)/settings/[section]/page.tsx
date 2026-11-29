import { notFound } from "next/navigation";
import { SettingsView } from "./SettingsView";
import { isSettingsSection, SETTINGS_SECTIONS } from "./sections";

export const dynamicParams = false;
export const generateStaticParams = () => SETTINGS_SECTIONS.map((section) => ({ section }));

export default async function SettingsPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isSettingsSection(section)) notFound();
  return <SettingsView section={section} />;
}
