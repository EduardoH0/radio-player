// icy-reader.ts
import { parseIcyStream } from "./icy-parser";


export async function startIcyReader(
    url: string,
    onMetadata: (title: string) => void,
    signal: AbortSignal
): Promise<void> {
    // Tell server the client supports Icy-MetaData
    const response = await fetch(url, {
        headers: { "Icy-MetaData": "1" },
        signal  // stop metadata connection on station change or playback stop
    });

    // Close the connection before bailing out, otherwise, if the body is not
    // read or canceled, the stream keeps downloading in the background until
    // the signal aborts.
    const fail = (message: string): never => {
        void response.body?.cancel().catch(() => {});
        throw new Error(message);
    }

    if (!response.ok) {
        fail(`HTTP error: ${response.status}`)
    }

    // Get number of audio bytes between metadata blocks
    const metaintHeader = response.headers.get("icy-metaint");
    if (!metaintHeader) {
        fail("Missing icy-metaint response header");
    }

    const metaint = Number(metaintHeader);
    if (!Number.isSafeInteger(metaint) || metaint <= 0) {
        fail(`Invalid icy-metaint value: ${metaintHeader}`);
    }

    if (!response.body) {
        throw new Error("Response has no body");
    }

    await parseIcyStream(
        response.body,
        metaint,
        onMetadata,
        signal
    );
}
