// remote-library-repository.ts
import type { RadioLibrary } from "../models/radio-library";
import { 
    type LibraryRepository,
    LibraryConflictError,
    LibraryAuthError
} from "./library-repository";
import { libraryFromData, libraryToData, type LibraryData } from './library-serialization';
import { loadLibrary, saveLibrary } from "./storage";
import { apiFetch } from "./api-client";

const LIBRARY_PATH = "/api/library";

export class RemoteLibraryRepository implements LibraryRepository {
    private readonly token: string;
    private etag: string | null = null;
    private pending: Promise<void> = Promise.resolve();
    private conflicted: boolean = false;

    constructor(token: string) {
        this.token = token;
    }

    async load(): Promise<RadioLibrary> {
        let response: Response;
        try {
            response = await apiFetch(
                LIBRARY_PATH,
                this.token,
                { cache: "no-store" }  // fresh request
            );
        } catch {
            return loadLibrary();  // offline: last synced copy
        }

        if (response.status === 401) throw new LibraryAuthError();

        if (response.status === 404) {
            // First sign-in: upload what this device already has
            const local = loadLibrary();
            this.etag = null;
            await this.put(JSON.stringify(libraryToData(local)));
            return local;
        }

        if (!response.ok) throw new Error(`Loading library failed: ${response.status}`);

        this.etag = response.headers.get("ETag");
        this.conflicted = false;  // fresh server copy; saving is safe again.
        const library = libraryFromData(await response.json() as LibraryData);
        saveLibrary(library);  // refresh the local cache
        return library;
    }

    async save(library: RadioLibrary): Promise<void> {
        // local cache first: a change is never lost on this device
        saveLibrary(library);

        // Snapshot now: the library object keeps changing while earlier saves
        // are in flight.
        const body = JSON.stringify(libraryToData(library));

        // Queue of async operations. One PUT at a time, so each one sends the
        // ETag returned by the previous one.
        this.pending = this.pending
            .catch(() => undefined)  // a failed block must not block the next
            .then(() => this.put(body));
        return this.pending;
    }

    private async put(body: string): Promise<void> {
        if (this.conflicted) throw new LibraryConflictError();
        // sending json...
        const headers = new Headers({ "Content-Type": "application/json" });
        // skip If-Match on first time, when user has no library (etag === null)
        if (this.etag) headers.set("If-Match", this.etag);

        const response = await apiFetch(LIBRARY_PATH, this.token, {
            method: "PUT",
            headers,
            body,
        });

        if (response.status === 401) throw new LibraryAuthError();
        if (response.status === 412) {
            this.conflicted = true;
            throw new LibraryConflictError();
        }
        if (!response.ok) throw new Error(`Saving library failed: ${response.status}`);

        this.etag = response.headers.get("ETag");
    }
}
