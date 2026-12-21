// images.ts
const MAX_IMAGE_BYTES = 200 * 1024;  // 200 KiB
const MAX_IMAGES_PER_USER = 300;
const IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";

// /images/<userId>/<uuid>.webp. Stric, so only keys we create can match.
// parentheses `()` define capture groups for later matching.
// URL path is "/" + the R2 key, as an R2 custom domain would serve it.
const IMAGE_PATH = /^\/images\/([A-Za-z0-9_-]+)\/([A-Za-z0-9-]+\.webp)$/;

const userPrefix = (userId: string) => `images/${userId}/`;
const imageKey = (userId: string, file: string) => `${userPrefix(userId)}${file}`;

export async function postImage(
    request: Request,
    userId: string,
    env: Env
): Promise<Response> {
    if (request.headers.get("Content-Type") !== "image/webp") {
        return new Response("Only image/webp is accepted", { status: 415 });
    }
    // Cheap early rejection; the real check is the byte count below
    if (Number(request.headers.get("Content-length") ?? 0) > MAX_IMAGE_BYTES) {
        return new Response("Image too large", { status: 413 });
    }

    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
        return new Response("Image too large", { status: 413 });
    }
    if (!isWebp(bytes)) {
        return new Response("Not a WebP image", { status: 415 });
    }

    const existing = await env.BUCKET.list({
        prefix: userPrefix(userId),
        limit: MAX_IMAGES_PER_USER,
    });
    if (existing.objects.length >= MAX_IMAGES_PER_USER) {
        return new Response("Image limit reached", { status: 403 });
    }

    const file = `${crypto.randomUUID()}.webp`;
    await env.BUCKET.put(imageKey(userId, file), bytes, {
        httpMetadata: {
            contentType: "image/webp",
            cacheControl: IMAGE_CACHE_CONTROL
        },
    });

    // Empty: served by this Worker. Later: an R2 custom domain.
    const base = env.PUBLIC_IMAGES_BASE || new URL(request.url).origin;
    const url = `${base}/${imageKey(userId, file)}`;

    return Response.json({ url }, { status: 201 });
}

export async function getImage(
    request: Request,
    pathname: string,
    env: Env
): Promise<Response> {
    const match = IMAGE_PATH.exec(pathname);
    if (!match) return new Response("Not found", { status: 404 });

    const key = imageKey(match[1], match[2]);

    if (request.method === "HEAD") {
        const object = await env.BUCKET.head(key);
        if (!object) return new Response("Not found", { status: 404 });
        return new Response(null, { headers: imageHeaders(object) });
    }
    
    const object = await env.BUCKET.get(key);
    if (!object) return new Response("Not found", { status: 404 });
    return new Response(object.body, { headers: imageHeaders(object) });
}

function imageHeaders(object: R2Object): Headers {
    const headers = new Headers();
    object.writeHttpMetadata(headers);  // Content-Type + Cache-Control stored at upload
    headers.set("ETag", object.httpEtag);
    headers.set("Content-Length", object.size.toString());
    return headers;
}

// R2 keys of this user's images referenced by a library document
export function imageKeysIn(library: unknown, userId: string): Set<string> {
    const keys = new Set<string>();
    const stations = (library as { stations?: unknown } | null)?.stations;
    if (!Array.isArray(stations)) return keys;

    for (const station of stations) {
        const artwork = (station as { artwork?: unknown } | null)?.artwork;
        if (typeof artwork !== "string") continue;

        let pathname: string;
        try {
            pathname = new URL(artwork).pathname;  // ignore hostname
        } catch {
            continue;  // not an absolute URL, e.g. a relative static path
        }

        const match = IMAGE_PATH.exec(pathname);
        if (match && match[1] === userId) keys.add(imageKey(userId, match[2]));
    }
    return keys;
}

export async function deleteUnreferencedImages(
    before: Set<string>,
    after: Set<string>,
    env: Env
): Promise<void> {
    const removed = [...before].filter(key => !after.has(key));
    // Delete all images in one call
    if (removed.length > 0) await env.BUCKET.delete(removed);
}

function isWebp(bytes: Uint8Array): boolean {
    // RIFF container: "RIFF" <4-byte size> "WEBP"
    const ascii = (start: number, end: number) =>
        String.fromCharCode(...bytes.subarray(start, end));
    return bytes.byteLength >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
}
