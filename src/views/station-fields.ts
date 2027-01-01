// station-fields.ts
import type { RadioStation } from "../models/radio-station";
import { browserRegion } from "../models/countries";

export type StationDraft = Partial<RadioStation>;

export interface StationField {
    key: string;
    label: string;
    control: "text" | "url" | "country";
    required?: boolean;
    placeholder?: string;
    initial?: () => string;  // value for a new station
    read(station: StationDraft): string;  // station → input text
    write(draft: StationDraft, value: string): void;  // input text → text
}

// RadioStation keys whose value is a string (optional or not), except id.
// Same as: type StringKey = "url" | "title" | "country"; (being all the other
// properties of the interface optional `?` or `id`).
type StringKey = Exclude<{
    [K in keyof RadioStation]-?: RadioStation[K] extends string | undefined ? K : never
}[keyof RadioStation], "id">;

function stringField(
    key: StringKey,
    label: string,
    control: StationField["control"],
    options: Pick<StationField, "required" | "placeholder" | "initial"> = {}
): StationField {
    return {
        key, label, control, ...options,
        read: station => station[key] ?? "",
        write: (draft, value) => {
            const trimmed = value.trim();
            if (trimmed) draft[key] = trimmed;
            else delete draft[key];  // empty input removes the field
        },
    };
}

const tagsField: StationField = {
    key: "tags",
    label: "Genres",
    control: "text",
    placeholder: "jazz, soul, news",
    read: station => station.tags?.join(", ") ?? "",
    write: (draft, value) => {
        const tags = [
            ...new Set(value.split(",").map(tag => tag.trim()).filter(Boolean))
        ];
        if (tags.length > 0) draft.tags = tags;
        else delete draft.tags;
    },
};

export const STATION_FIELDS: StationField[] = [
    stringField("url", "Stream URL", "url", { required: true, placeholder: "https://..." }),
    stringField("title", "Title", "text", { required: true }),
    stringField("country", "Country", "country", { initial: browserRegion }),
    tagsField,
];
