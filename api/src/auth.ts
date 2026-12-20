// auth.ts
const OWNER_ID = "owner";
const encoder = new TextEncoder();

export function authenticate(request: Request, env: Env): string | null {
    const header = request.headers.get("Authorization") ?? "";
    if (!header.startsWith("Bearer ")) return null;

    const given = encoder.encode(header.slice("Bearer ".length));
    const expected = encoder.encode(env.API_TOKEN);

    // Do not return early if lengths do not match, not to expose secrets' length...
    const lengthsMatch = given.byteLength === expected.byteLength;

    // constant-time comparison (Workers specific API)
    const isValid = lengthsMatch
        ? crypto.subtle.timingSafeEqual(given, expected)
        : !crypto.subtle.timingSafeEqual(given, given);  // make it false

    return isValid ? OWNER_ID : null;
}
