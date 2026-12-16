// library-serialization.ts
import { RadioLibrary } from "../models/radio-library";
import { RadioCollection } from "../models/radio-collection";
import type { RadioStation } from "../models/radio-station";

export interface StationData extends Omit<RadioStation, "id"> {
    id?: string;
}

export interface CollectionData {
    id?: string;
    name: string;
    stationIds?: string[];
}

export interface LibraryData {
    stations?: StationData[];
    collections?: CollectionData[];
}

export function libraryFromData(data: LibraryData): RadioLibrary {
    const stations: RadioStation[] = (data.stations ?? []).map(
        station => ({ ...station, id: station.id ?? crypto.randomUUID()})
    );

    const collections: RadioCollection[] = (data.collections ?? []).map(
        collection => new RadioCollection(
            collection.id ?? crypto.randomUUID(),
            collection.name,
            collection.stationIds ?? []
        )
    );
    return new RadioLibrary(stations, collections);
}

export function libraryToData(library: RadioLibrary): LibraryData {
    return {
        stations: library.stations,
        collections: library.collections.map(
            ({ id, name, stationIds }) => ({ id, name, stationIds })
        ),
    }
}
