/** Long enough for Safari, which takes the file some time after the press. */
const URL_LIFETIME_MS = 60_000;

/**
 * Has the browser save a CSV file under `fileName` as it is, with `.csv` added when it is missing, from a `blob:` URL
 * that is freed afterwards.
 */
export function saveCsv(fileName: string, blob: Blob): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName.toLowerCase().endsWith(".csv") ? fileName : `${fileName}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), URL_LIFETIME_MS);
}
