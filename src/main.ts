// main.ts
import './style.css'
import { App } from "./app.ts"
import type { LibraryRepository } from './services/library-repository.ts';
import { LibraryAuthError } from './services/library-repository.ts';
import { LocalLibraryRepository } from "./services/local-library-repository.ts";
import { RemoteLibraryRepository } from './services/remote-library-repository.ts';
import { isSignedIn, getToken, signOut } from './services/session.ts';

function createLibraryRepository(): LibraryRepository {
    const token = getToken();
    return isSignedIn() && token
        ? new RemoteLibraryRepository(token)
        : new LocalLibraryRepository();
}

const app = new App(createLibraryRepository());
app.start().catch((error: unknown) => {
    if (error instanceof LibraryAuthError) {
        signOut();  // stale token: restart in local mode
        return;
    }
    console.error("Failed to start app", error);
});
