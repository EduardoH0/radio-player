// library-repository.ts
import type { RadioLibrary } from "../models/radio-library";

export interface LibraryRepository {
    load(): Promise<RadioLibrary>;
    save(library: RadioLibrary): Promise<void>;
}
