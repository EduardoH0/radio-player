// cors.ts
const DEV_ORIGINS = ["http://localhost:5173", "https://localhost:5173"]
const PROD_ORIGINS = ["https://eduardoh0.github.io"]

export function corsHeaders(request: Request, env: Env): Headers | null {
    const origin = request.headers.get("Origin");
    if (!origin) return new Headers();  // curl / same-origin

    const allowedOrigins = env.ENVIRONMENT === "development"
        ? [...DEV_ORIGINS, ...PROD_ORIGINS]
        : PROD_ORIGINS;
    if (!allowedOrigins.includes(origin)) return null;  // caller returns 403

    return new Headers({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match",
        "Access-Control-Expose-Headers": "ETag", // without this, JS can't read ETag
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin"  // avoid cache issue with requests comming from diff places
    });
}
