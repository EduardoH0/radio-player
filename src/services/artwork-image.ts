// artwork-image.ts
const MAX_SIDE = 512;  // px, longest side
const MAX_IMAGE_BYTES = 200 * 1024;  // 200 KiB, same limit as the API
const QUALITIES = [0.85, 0.7, 0.5];  // try lower until it fits

let nativeWebp: boolean | undefined;  // known after the first encode

/** Any image file → WebP of at mots MAX_SIDE px and MAX_BYTES.
* Keeps transparency.
* */
export async function toArtworkWebp(file: File): Promise<Blob> {
    const bitmap = await createImageBitmap(file);  // throws if not a readable image
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    for (const quality of QUALITIES) {
        const blob = await encodeWebp(canvas, quality);
        if (blob.size <= MAX_IMAGE_BYTES) return blob;
    }
    throw new Error("Image too large even after compression");
}

async function encodeWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
    if (nativeWebp !== false) {
        const blob = await new Promise<Blob | null>(resolve =>
            canvas.toBlob(resolve, "image/webp", quality)); 
        // Safari ignores unsupported types and gives back a PNG
        nativeWebp = blob?.type === "image/webp";
        if (blob && nativeWebp) return blob;
    }

    // Fallback (Safari / iPhone): libwebp compiled to WebAssembly,
    // downloaded only the first time it is needed.
    const { default: encode } = await import("@jsquash/webp/encode");
    const pixels = canvas.getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height);
    const buffer = await encode(pixels, { quality: quality * 100 });
    return new Blob([buffer], { type: "image/webp" });
}
