// library.ts
import { deleteUnreferencedImages, imageKeysIn } from "./images";

const MAX_LIBRARY_BYTES = 512 * 1024;  // 512 KiB

const libraryKey = (userId: string) => `libraries/${userId}.json`;
// no diff between weak and strong etag...
const stripQuotes = (etag: string) => etag.replace(/^W\//, "").replaceAll('"', "");

export async function getLibrary(userId: string, env: Env): Promise<Response> {
    const object = await env.BUCKET.get(libraryKey(userId));
    if (!object) return new Response("No library yet", { status: 404 });

    return new Response(object.body, {
        headers: {
            "Content-Type": "application/json",
            "ETag": object.httpEtag,
            "Cache-Control": "no-store"
        }
    });
}

export async function putLibrary(
    request: Request,
    userId: string,
    env: Env
): Promise<Response> {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_LIBRARY_BYTES) {
        return new Response("Library too large", { status: 413 });
    }
    const data = parseLibraryObject(body);
    if (!data) {
        return new Response("Invalid library", { status: 400 });
    }

    const key = libraryKey(userId); 
    const ifMatch = request.headers.get("If-Match");
    const options = { httpMetadata: { contentType: "application/json" } };

    if (!ifMatch) {
        // First save: only if no library exists yet. Nothing to clean up
        if (await env.BUCKET.head(key)) {
            return new Response("Library exists, send If-Match", { status: 412 });
        }
        const saved = await env.BUCKET.put(key, body, options);
        return new Response(null, { status: 204, headers: { "ETag": saved.httpEtag } });
    }

    // Update: read the version the client says it's replacing
    const previous = await env.BUCKET.get(key);
    if (!previous || previous.etag !== stripQuotes(ifMatch)) {
        return new Response("Library changed elsewhere", { status: 412 });
    }
    const previousData: unknown = await previous.json().catch(() => null);

    // onlyIf still protects against a save landing between the get and this put
    const saved: R2Object | null = await env.BUCKET.put(key, body, {
        ...options,
        onlyIf: { etagMatches: previous.etag },
    });
    if (!saved) return new Response("Library changed elsewhere", { status: 412 });

    // Only after the new version is stored:
    // never leave a station pointing to a deleted image
    await deleteUnreferencedImages(
        imageKeysIn(previousData, userId),
        imageKeysIn(data, userId),
        env
    );

    return new Response(null, { status: 204, headers: { "ETag": saved.httpEtag } });
}

function parseLibraryObject(body: string): object | null {
    try {
        const data: unknown = JSON.parse(body);
        return typeof data === "object" && data !== null && !Array.isArray(data)
            ? data
            : null;
    } catch {
        return null;
    }
}
