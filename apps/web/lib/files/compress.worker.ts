/// <reference lib="webworker" />
import { prepareFile } from "@personalhub/shared/files";

/** Web Worker entry: { id, file, original } → { id, ok, prepared | error }. */
self.onmessage = async (e: MessageEvent<{ id: number; file: File; original?: boolean }>) => {
  const { id, file, original } = e.data;
  try {
    const prepared = await prepareFile(file, { original });
    (self as unknown as Worker).postMessage({ id, ok: true, prepared });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: (err as Error).message });
  }
};
