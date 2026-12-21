// index.ts
import { corsHeaders } from "./cors";
import { authenticate } from "./auth";
import { getLibrary, putLibrary } from "./library";
import { getImage, postImage } from "./images";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const cors = corsHeaders(request, env);
        if (!cors) return new Response("Origin not allowed", { status: 403 });

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: cors });
        }

        const response = await route(request, env);
        cors.forEach((value, name) => response.headers.set(name, value));
        return response;
    },
};

async function route(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/library") {
        const userId = authenticate(request, env);
        if (!userId) return new Response("Unauthorized", { status: 401 });

        if (request.method === "GET") return getLibrary(userId, env);
        if (request.method === "PUT") return putLibrary(request, userId, env);
        return new Response("Method not allowed", { status: 405 });
    }

    if ((request.method === "GET" || request.method === "HEAD")
        && pathname.startsWith("/images/")) {
        return getImage(request, pathname, env);  // public: <img> can't send a token
    }

    if (pathname === "/api/images") {
        const userId = authenticate(request, env);
        if (!userId) return new Response("Unauthorized", { status: 401 });

        if (request.method === "POST") return postImage(request, userId, env);
        return new Response("Method not allowed", { status: 405 });
    }

    return new Response("Not found", { status: 404 });
}
