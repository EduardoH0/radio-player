// icy-parser.ts
import chardet from "chardet";


export async function parseIcyStream(
    body: ReadableStream<Uint8Array>,
    metaint: number,
    onMetadata: (title: string) => void,
    signal?: AbortSignal
): Promise<void> {

    const reader = body.getReader();
    const streamReader = new IcyStreamReader(reader);

    try {
        while (!signal?.aborted) {
            // Skip audio (size == metaint); only need metadata after it
            await streamReader.skipBytes(metaint);  // nothing to do with returned audio

            // Read length byte (size == 1)
            const [lengthByte] = await streamReader.readBytes(1);
            const metadataLength = 16 * lengthByte;

            if (metadataLength === 0) {
                continue;
            }

            // Read metadata and decode
            const metadataBytes = await streamReader.readBytes(metadataLength);
            const decodedData = decodeMetadata(metadataBytes);

            if (decodedData) {
                onMetadata(decodedData);
            }
        }
    } finally {
        // Whatever the exit (abort, error, callback throwing), close the stream.
        void reader.cancel().catch(() => {});
    }
}


class IcyStreamReader {
    private chunk: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
    private position: number = 0;  // next unread byte in `chunk`
    private reader: ReadableStreamDefaultReader<Uint8Array>;

    constructor(reader: ReadableStreamDefaultReader<Uint8Array>) {
        this.reader = reader;
    }

    /** Discards `count` bytes without copying them (the audio). */
    async skipBytes(count: number): Promise<void> {
        while (count > 0) {
            await this.ensureData();
            const n = Math.min(count, this.chunk.length - this.position);
            this.position += n;
            count -= n;
        }
    }

    /** Returns the next `count` bytes (length byte, metadata block). */
    async readBytes(count: number): Promise<Uint8Array> {
        const result = new Uint8Array(count);
        let filled = 0;

        while (filled < count) {
            await this.ensureData();
            const n = Math.min(
                count - filled,
                this.chunk.length - this.position
            );
            // subarray() is a view, not a copy; set() does the single copy
            result.set(
                this.chunk.subarray(this.position, this.position + n),
                filled
            );
            this.position += n;
            filled += n;
        }

        return result;
    }

    /** Loads the next network chunk once the current one is used up. */
    private async ensureData(): Promise<void> {
        while (this.position >= this.chunk.length) {
            const { value, done } = await this.reader.read();
            if (done) {
                throw new Error("Stream ended unexpectedly");
            }
            this.chunk = value;
            this.position = 0
        }
    }
}


function decodeMetadata(metadataBytes: Uint8Array): string | null {
    let metadata: string;

    const encoding = chardet.detect(metadataBytes) ?? "windows-1252";
    try {
        metadata = new TextDecoder(encoding).decode(metadataBytes);
    } catch {
        metadata = new TextDecoder("windows-1252").decode(metadataBytes);
    }
    // block padded with null characters (\0) to reach a multiple of 16 bytes
    const text = metadata.replace(/\0+$/, "");
    // look for `StreamTitle`; not 100% sure this is the key in all cases...
    // stop at first `';`
    const match = text.match(/StreamTitle='(.*?)';/)

    return match?.[1] || null
}
