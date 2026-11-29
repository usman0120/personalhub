"use client";

import { useReportWebVitals } from "next/web-vitals";

/** Logs Core Web Vitals to the console (console.debug — visible with "Verbose" levels). */
export function WebVitals() {
  useReportWebVitals((m) => console.debug(`[vitals] ${m.name} ${Math.round(m.value)}${m.name === "CLS" ? "" : "ms"} (${m.rating})`));
  return null;
}
