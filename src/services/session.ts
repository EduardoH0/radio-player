// session.ts
import { apiFetch, isApiConfigured } from "./api-client";

const TOKEN_KEY = "radio-api-token";

export function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function isSignedIn(): boolean {
    return isApiConfigured() && getToken() !== null;
}

/** Checks the token against the API before storing it. */
export async function signIn(token: string): Promise<boolean> {
    const response = await apiFetch("/api/library", token, { method: "GET" });
    if (response.status === 401) return false;
    if (!response.ok && response.status !== 404) {
        throw new Error(`Sign-in failed: ${response.status}`);
    }

    localStorage.setItem(TOKEN_KEY, token);
    location.reload();
    return true;
}

export function signOut(): void {
    localStorage.removeItem(TOKEN_KEY);
    location.reload();
}
