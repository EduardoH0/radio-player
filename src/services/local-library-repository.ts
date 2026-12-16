// local-library-repository.ts
import type { RadioLibrary } from "../models/radio-library";
import type { LibraryRepository } from "./library-repository";
import { loadLibrary, saveLibrary } from "./storage";

export class LocalLibraryRepository implements LibraryRepository {
    async load(): Promise<RadioLibrary> {
        return loadLibrary();
    }

    /** async so if `saveLibrary` throws (e.g. unlikely full localStorage), the
        * error comes back as a rejected promise. */
    async save(library: RadioLibrary): Promise<void> {
        saveLibrary(library);
    }
}
