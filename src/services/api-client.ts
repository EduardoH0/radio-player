// api-client.ts
const API_URL = import.meta.env.VITE_API_URL as string | undefined;

export function isApiConfigured(): boolean {
    return Boolean(API_URL);
}

export function apiFetch(
    path: string,
    token: string,
    init: RequestInit = {}
): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(new URL(path, API_URL), { ...init, headers });
}
