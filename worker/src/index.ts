// index.ts
import { parseIcyStream } from "../../src/services/metadata/icy-parser";

interface Env {
    ENVIRONMENT: "development" | "production";
}

// How long EventSource waits before reconnecting after this stream ends
// (upstream dropped, CPU limit hit, newtwork blip)
const SSE_RETRY_MS = 3000;

const encoder = new TextEncoder();

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);

        // CORS access control
        const allowedOrigins = env.ENVIRONMENT === "development"
            ? new Set([
                "http://localhost:5175",
                "https://localhost:5175",
                "https://eduardoh0.github.io"
            ])
            : new Set([
                "https://eduardoh0.github.io"
            ]);

        const origin = request.headers.get("Origin");

        if (!origin && env.ENVIRONMENT === "production") {
            return new Response("No origin", { status: 403 });
        }

        if (origin && !allowedOrigins.has(origin)) {
            return new Response("Origin not allowed", { status: 403 });
        }

        const corsHeaders: HeadersInit = origin ? {
            "Access-Control-Allow-Origin": origin,
            // Avoid cache issues with requests coming from different places, e.g.:
            // from local frontend and deployed frontend.
            "Vary": "Origin"  
        } : {};

        if (request.method === "OPTIONS") {
            return new Response(null, {
                headers: {
                    ...corsHeaders,
                    "Access-Control-Allow-Methods": "GET, OPTIONS"
                }
            });
        }

        if (request.method !== "GET" || url.pathname !== "/metadata") {
            return new Response("Not found", {
                status: 404,
                headers: corsHeaders
            });
        }

        const stationUrl = parseStationUrl(url.searchParams.get("url"));
        if (!stationUrl) {
            return new Response("Invalid station URL", {
                status: 400,
                headers: corsHeaders
            });
        }

        const abortController = new AbortController();

        let upstream: Response;

        try {
            upstream = await fetch(stationUrl, {
                headers: {
                    "Icy-MetaData": "1",
                    // Needed to bypass occasional 403 error (Forbidden)
                    "User-Agent": "Mozilla/5.0"  // Needed to bypass 403 error 
                },
                signal: abortController.signal
            });

            if (!upstream.ok) {
                throw new Error(`Upstream HTTP error: ${upstream.status}`);
            }

            const metaintHeader = upstream.headers.get("icy-metaint");

            if (!metaintHeader) {
                throw new Error("Missing icy-metaint response header");
            }

            const metaint = Number(metaintHeader);

            if (!Number.isSafeInteger(metaint) || metaint <= 0) {
                throw new Error(`Invalid icy-metaint: ${metaintHeader}`);
            }

            if (!upstream.body) {
                throw new Error("Upstream response has no body");
            }

            const stream = createMetadataStream(
                upstream.body,
                metaint,
                abortController
            );

            return new Response(stream, {
                headers: {
                    ...corsHeaders,
                    // Tell the client that the response follows the Server-Sent
                    // Events format (SSE)
                    "Content-Type": "text/event-stream; charset=utf-8",
                    "Cache-Control": "no-cache, no-transform"
                }
            });
        } catch (error) {
            abortController.abort();

            console.error("Could not connect to upstream station:", error);

            return new Response("Could not connect to station", {
                status: 502, // Bad Gateway
                headers: corsHeaders
            });
        }
    }
};

function parseStationUrl(value: string | null): string | null {
    if (!value || value.length > 2048) return null;
    try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" || parsed.protocol === "http:"
            ? parsed.href
            : null;
    } catch {
        return null;
    }
}

function createMetadataStream(
    body: ReadableStream<Uint8Array>,
    metaint: number,
    abortController: AbortController
): ReadableStream<Uint8Array> {

    // Track whether the client has cancelled the stream
    let cancelled = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    return new ReadableStream<Uint8Array>({
        start(controller) {
            const send = (data: string) => {
                if (!cancelled) {
                    controller.enqueue(encoder.encode(data));
                }
            };

            // Send on connected to check everything working
            send(`retry: ${SSE_RETRY_MS}\n: connected\n\n`);

            // Keep connection active.
            // Avoid potential automatic closing of connection if idle for
            // too long...
            heartbeat = setInterval(() => {
                send(": keep-alive\n\n");
            }, 15_000);

            // we want start to finish setup immediately, not wait until the radio
            // stops brodcasting. Achieved via `void`.
            void (async () => {
                try {
                    await parseIcyStream(
                        body,
                        metaint,
                        (title) => {
                            send(`data: ${JSON.stringify({ title })}\n\n`);
                        },
                        abortController.signal
                    );
                } catch (error) {
                    // Upstream dropped or sent garbage. End the SSE cleanly;
                    // EventSource reconnects on its own and the 502 path handles
                    // a station that stays down.
                    if (!cancelled) {
                        console.warn("Upstream metadata stream ended:", error);
                    }
                } finally {
                    if (heartbeat) {
                        clearInterval(heartbeat);
                    }
                    if (!cancelled) {
                        controller.close();
                    }
                }
            })();
        },

        cancel(reason) {
            cancelled = true;
            abortController.abort(reason);

            if (heartbeat) {
                clearInterval(heartbeat);
            }
        }
    });
}
