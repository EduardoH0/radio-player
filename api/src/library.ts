// library.ts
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
    if (!isObjectJson(body)) {
        return new Response("Invalid library", { status: 400 });
    }

    const key = libraryKey(userId); 
    const ifMatch = request.headers.get("If-Match");
    let saved: R2Object | null;

    if (ifMatch) {
        // Update: only if nobody saved since the client loaded it
        saved = await env.BUCKET.put(key, body, {
            onlyIf: { etagMatches: stripQuotes(ifMatch) },
            httpMetadata: { contentType: "application/json" },
        });
    } else {
        // First save: only if no library exists yet
        if (await env.BUCKET.head(key)) {
            return new Response("Library exists, send If-Match", { status: 412 });
        }
        saved = await env.BUCKET.put(key, body, {
            httpMetadata: { contentType: "application/json" },
        });
    }

    if (!saved) return new Response("Library changed elsewhere", { status: 412 });
    return new Response(null, { status: 204, headers: { "ETag": saved.httpEtag } });
}

function isObjectJson(body: string): boolean {
    try {
        const data: unknown = JSON.parse(body);
        return typeof data === "object" && data !== null && !Array.isArray(data);
    } catch {
        return false;
    }
}
