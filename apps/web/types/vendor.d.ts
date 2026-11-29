// Minimal typings for the two pre-approved libraries that ship without types (avoids extra @types deps).
declare module "ua-parser-js" {
  interface Result {
    browser: { name?: string; version?: string };
    os: { name?: string; version?: string };
    device: { type?: string; vendor?: string; model?: string };
  }
  export default class UAParser {
    constructor(ua?: string);
    getResult(): Result;
  }
}
declare module "qrcode" {
  export function toDataURL(text: string, opts?: { margin?: number; width?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): Promise<string>;
}
