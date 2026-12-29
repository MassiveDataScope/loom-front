/** Long enough for Safari, which takes the file some time after the press. */
const URL_LIFETIME_MS = 60_000;

/** A file the browser saves under a name, from a `blob:` URL that is freed afterwards. */
export class FileDownload {
  private constructor(private readonly fileName: string) {}

  /** A CSV file under `fileName` as it is, with `.csv` added when it is missing. */
  static csv(fileName: string): FileDownload {
    return new FileDownload(fileName.toLowerCase().endsWith(".csv") ? fileName : `${fileName}.csv`);
  }

  save(blob: Blob): void {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = this.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), URL_LIFETIME_MS);
  }
}
