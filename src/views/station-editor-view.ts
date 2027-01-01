// station-editor-view.ts
import type { View } from "./view";
import type { RadioStation } from "../models/radio-station";
import { countryOptions } from "../models/countries";
import { STATION_FIELDS, type StationDraft, type StationField } from "./station-fields";
import { ArtworkPicker } from "../elements/artwork-picker";

type Control = HTMLInputElement | HTMLSelectElement;
type TestStatus = "testing" | "ok" | "failed" | null;

export interface StationEditorCallbacks {
    onSave(draft: StationDraft, original: RadioStation | null): void;
    onCancel(): void;
    onTestStream(url: string, title: string): Promise<boolean>;
    confirmSaveUntested(): Promise<boolean>;
    // Yet present only when signed in; without it the editor has not artwork field
    uploadArtwork?: (image: Blob) => Promise<string>;
    onArtworkUploadFailed(): void;
}

export class StationEditorView implements View {
    // No compact title. Needed by typescript: a class sharing no member
    // with View (all optional) is rejected as "no properties in common".
    readonly compactTitle = null;

    private readonly header: HTMLElement;
    private readonly form: HTMLFormElement;
    private readonly callbacks: StationEditorCallbacks;
    private readonly controls = new Map<string, Control>();
    private readonly testStatus: HTMLSpanElement;
    private readonly artwork: ArtworkPicker | null;

    private original: RadioStation | null = null;
    private testedUrl: string | null = null;
    private saving = false;

    constructor(
        header: HTMLElement,
        form: HTMLFormElement,
        callbacks: StationEditorCallbacks
    ) {
        this.header = header;
        this.form = form;
        this.callbacks = callbacks;

        this.testStatus = document.createElement("span");
        this.testStatus.className = "station-test-status";

        this.artwork = callbacks.uploadArtwork
            ? new ArtworkPicker(callbacks.uploadArtwork)
            : null;

        this.buildForm();

        // Fires only after the browser's own checks (required, type=url, pattern) pass
        this.form.addEventListener("submit", event => {
            event.preventDefault();
            void this.save();
        });
    }

    open(station: RadioStation | null): void {
        this.original = station;
        this.testedUrl = station?.url ?? null;  // an existing station's URL counts as tested
        this.header.textContent = station ? "Edit station" : "New station";

        for (const field of STATION_FIELDS) {
            this.controls.get(field.key)!.value = station
                ? field.read(station)
                : field.initial?.() ?? "";
        }
        this.setTestStatus(null);

        this.artwork?.reset(station?.artwork);
    }

    private buildForm(): void {
        if (this.artwork) this.form.append(this.artwork.element);

        for (const field of STATION_FIELDS) {
            const label = document.createElement("label");
            label.className = "station-field";

            const caption = document.createElement("span");
            caption.textContent = field.label;

            const control = this.createControl(field);
            label.append(caption, control);

            if (field.key === "url") {
                const playContainer = document.createElement("span");
                playContainer.className = "station-editor-play-container";
                control.addEventListener("input", () => {
                    this.setTestStatus(null);
                });
                playContainer.append(this.createTestButton(), this.testStatus);
                label.append(playContainer);
            }

            this.controls.set(field.key, control);
            this.form.append(label);
        }

        const cancel = document.createElement("button");
        cancel.className = "station-editor-form-btn";
        cancel.id = "station-editor-cancel-btn";
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => { this.callbacks.onCancel(); });

        const save = document.createElement("button");
        save.className = "station-editor-form-btn";
        save.id = "station-editor-save-btn";
        save.type = "submit";
        save.textContent = "Save";

        const actions = document.createElement("div");
        actions.className = "station-form-actions";
        actions.append(cancel, save);
        this.form.append(actions);
    }

    private createControl(field: StationField): Control {
        if (field.control === "country") {
            const select = document.createElement("select");
            select.className = "station-editor-select";
            select.name = field.key;
            select.required = field.required ?? false;
            select.append(new Option("—", ""));
            for (const { code, name } of countryOptions()) {
                select.append(new Option(name, code));
            }
            return select;
        }

        const input = document.createElement("input");
        input.className = "station-editor-input";
        input.name = field.key;
        input.type = field.control;
        input.required = field.required ?? false;
        input.placeholder = field.placeholder ?? "";
        // type=url alone allows ftp: etc.
        if (field.control === "url") input.pattern = "https?://.+";
        return input
    }
    
    private createTestButton(): HTMLButtonElement {
        const button = document.createElement("button");
        button.className = "station-editor-form-btn";
        button.id = "station-editor-test-btn";
        button.type = "button";
        button.textContent = "Play";
        button.addEventListener("click", () => { void this.testStream(); });
        return button;
    }

    private async testStream(): Promise<boolean> {
        const input = this.controls.get("url")!;
        // Check whether input text complies with pattern `https?://.+`
        // NOTE: http allowed... keep track
        if (!input.reportValidity()) return false;

        const url = input.value.trim();
        const title = this.controls.get("title")!.value.trim() || "Unknown";

        this.setTestStatus("testing");
        const ok = await this.callbacks.onTestStream(url, title);
        this.setTestStatus(ok ? "ok" : "failed");
        if (ok) this.testedUrl = url;
        return ok;
    }

    private async save(): Promise<void> {
        if (this.saving || this.artwork?.busy) return;
        this.saving = true;
        try {
            // Start from the original: keeps fields the form does not show for now... 
            const draft: StationDraft = { ...this.original };
            for (const field of STATION_FIELDS) {
                field.write(draft, this.controls.get(field.key)!.value);
            }

            if (draft.url !== this.testedUrl) {
                const ok = await this.testStream();
                if (!ok && !await this.callbacks.confirmSaveUntested()) return;
            }

            // Last step: nothing is upload if the user backs out above
            if (this.artwork) {
                try {
                    const artwork = await this.artwork.resolve();
                    if (artwork) draft.artwork = artwork;
                    else delete draft.artwork;
                } catch (error) {
                    console.error(error);
                    this.callbacks.onArtworkUploadFailed();
                    return;
                }
            }

            this.callbacks.onSave(draft, this.original);
        } finally {
            // An upload takes time. Without the flag, a second tap on Save would
            // upload twice.
            this.saving = false;
        }
    }

    private setTestStatus(status: TestStatus): void {
        this.testStatus.dataset.status = status ?? "";
        this.testStatus.style.backgroundColor = 
            status === "testing" ? "#f5c400"
            : status === "ok" ? "#008A45"
            : status === "failed" ? "#da001a"
            : "";
    }
}
