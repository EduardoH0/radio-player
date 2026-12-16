// main.ts
import './style.css'
import { App } from "./app.ts"
import { LocalLibraryRepository } from "./services/local-library-repository";


const app = new App(new LocalLibraryRepository);
app.start().catch((error: unknown) => {
    console.error("Failed to start app", error);
});
