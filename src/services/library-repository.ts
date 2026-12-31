// library-repository.ts
import type { RadioLibrary } from "../models/radio-library";

export interface LibraryRepository {
    load(): Promise<RadioLibrary>;
    save(library: RadioLibrary): Promise<void>;
}

export class LibraryConflictError extends Error {
    constructor() {
        super("Library changed elsewhere");
        this.name = "LibraryConflictError";
    }
}

export class LibraryAuthError extends Error {
    constructor() {
        super("Not authorized");
        this.name = "LibraryAuthError";
    }
}
