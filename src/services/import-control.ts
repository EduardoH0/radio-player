import { importLibrary } from "./library-file"
import type { RadioLibrary } from "../models/radio-library"


export function attachImportControl(
    onImported: (library: RadioLibrary) => void
): () => void {
    const fileInput = document.querySelector<HTMLInputElement>("#import-file");

    fileInput?.addEventListener("change", () => {
        void (async () => {
            const file = fileInput.files?.[0];

            if (!file) {
                return;
            }

            onImported(await importLibrary(file));
            fileInput.value = "";  // allow re-importing the same file
        })()
    });

    return () => { fileInput?.click(); };
}
