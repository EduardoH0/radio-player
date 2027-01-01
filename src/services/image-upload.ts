// image-upload.ts
import { apiFetch } from "./api-client";
import { getToken } from "./session";
import { LibraryAuthError } from "./library-repository";

/** Uploads a WebP and returns its public URL */
export async function uploadImage(image: Blob): Promise<string> {
    const token = getToken();
    if (!token) throw new LibraryAuthError();

    const response = await apiFetch("/api/images", token, {
        method: "POST",
        headers: { "Content-Type": "image/webp" },
        body: image,
    });
    if (response.status === 401) throw new LibraryAuthError();
    if (!response.ok) throw new Error(`Image upload failed: ${response.status}`);

    const { url } = await response.json() as { url: string };
    return url;
}
