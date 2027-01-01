// artwork-picker.ts
import { toArtworkWebp } from "../services/artwork-image";

export class ArtworkPicker {
    readonly element: HTMLElement;

    private readonly preview: HTMLImageElement;
    private readonly status: HTMLSpanElement;
    private readonly fileInput: HTMLInputElement;
    private readonly upload: (image: Blob) => Promise<string>;

    private saved: string | undefined;  // URL the station will keep
    private pending: Blob | null = null;  // converted, not uploaded yet
    private previewUrl: string | null = null;
    private converting = false;

    constructor(upload: (image: Blob) => Promise<string>) {
        this.upload = upload;

        this.element = document.createElement("div");
        this.element.className = "station-field artwork-picker";

        const caption = document.createElement("span");
        caption.textContent = "Artwork";

        const content = document.createElement("div");
        content.className = "artwork-picker-content";

        const actions = document.createElement("div");
        actions.className = "artwork-picker-actions";

        this.preview = document.createElement("img");
        this.preview.className = "artwork-picker-preview";
        this.preview.alt = "";

        this.fileInput = document.createElement("input");
        this.fileInput.type = "file";
        this.fileInput.accept = "image/*";
        this.fileInput.hidden = true;
        this.fileInput.addEventListener("change", () => {
            const file = this.fileInput.files?.[0];
            this.fileInput.value = "";  // so picking the same file again fires change
            if (file) void this.choose(file);
        });

        const choose = this.createButton("Choose image", () => this.fileInput.click());
        choose.id = "station-editor-choose-artwork-btn";
        const remove = this.createButton("Remove", () => this.show(undefined, null));
        remove.id = "station-editor-remove-artwork-btn";

        this.status = document.createElement("span");
        this.status.className = "artwork-picker-status";

        actions.append(choose, remove, this.status);
        content.append(this.preview, actions); 
        this.element.append(caption, content, this.fileInput);
    }

    get busy(): boolean {
        return this.converting;
    }

    /** Shows a station's current artwork and discards unsaved choices.*/
    reset(artwork: string | undefined): void {
        this.show(artwork, null);
        this.setStatus("");
    }

    /** Uploads a newly chosen image if there is one; returns the artwork to save. */
    async resolve(): Promise<string | undefined> {
        if (this.pending) {
            this.setStatus("Uploading…");
            try {
                this.saved = await this.upload(this.pending);
            } catch (error) {
                this.setStatus("Upload failed");
                throw error;  // throw the error so it reaches app.ts
            }
            this.pending = null;
            this.setStatus("");
        }
        return this.saved;
    }

    private async choose(file: File): Promise<void> {
        this.converting = true;
        this.setStatus("Converting…");
        try {
            const image = await toArtworkWebp(file);
            this.show(this.saved, image);
            this.setStatus(`${Math.ceil(image.size / 1024)} KB`);
        } catch (error) {
            console.error(error);
            this.setStatus("Could not use this image");
        } finally {
            this.converting = false;
        }
    }

    /** saved: the URL to keep; pending: a new image that replaces it on save. */
    private show(saved: string | undefined, pending: Blob | null): void {
        if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
        this.previewUrl = pending ? URL.createObjectURL(pending): null;

        this.saved = saved;
        this.pending = pending;
        this.preview.src = this.previewUrl ?? saved ?? "";
    }

    private setStatus(text: string): void {
        this.status.textContent = text;
    }

    private createButton(text: string, onClick: () => void): HTMLButtonElement {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "station-editor-form-btn";
        button.textContent = text;
        button.addEventListener("click", onClick);
        return button;
    }
}
