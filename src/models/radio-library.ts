// radio-library.ts
import type { RadioStation } from "./radio-station";
import { RadioCollection } from "./radio-collection";

export const ALL_STATIONS_COLLECTION_ID = "all-stations";
export const FAVORITES_COLLECTION_ID = "favorites";


export class RadioLibrary {
    public readonly stations: RadioStation[];
    public readonly collections: RadioCollection[];

    private readonly stationsById: Map<string, RadioStation>;

    constructor(
        stations: RadioStation[],
        collections: RadioCollection[] = []
    ) {
        this.stations = stations;
        this.collections = collections;

        this.stationsById = new Map(
            stations.map(station => [station.id, station])
        )
    }

    get favorites(): RadioCollection {
        return this.getCollection(FAVORITES_COLLECTION_ID)!;
    }

    get userCollections(): RadioCollection[] {
        return this.collections.filter(
            collection => collection.id !== FAVORITES_COLLECTION_ID
        );
    }

    addStation(station: RadioStation): void {
        // NOTE: `station.id` should be computed from station stream, otherwise
        // this check does not make much sense, since ids are random.
        if (this.stationsById.has(station.id)) {
            throw new Error(`Duplicate station id: ${station.id}`);
        }
        this.stations.push(station);
        this.stationsById.set(station.id, station);
    }

    updateStation(station: RadioStation): boolean {
        const index = this.stations.findIndex(s => s.id === station.id);
        if (index === -1) return false;
        this.stations[index] = station;
        this.stationsById.set(station.id, station);
        return true;
    }

    deleteStation(stationId: string): void {
        const index = this.stations.findIndex(s => s.id === stationId);
        if (index === -1) return;

        // Remove from collections
        for (const collection of this.collections) {
            collection.removeStation(stationId);
        }
        // Remove station
        this.stations.splice(index, 1);
        this.stationsById.delete(stationId);
    }

    deleteCollection(collectionId: string): void {
        if (collectionId === FAVORITES_COLLECTION_ID) {
            return;
        }
        const index = this.collections.findIndex(c => c.id === collectionId);
        this.collections.splice(index, 1);
    }

    isFavorite(stationId: string): boolean {
        return this.getCollection(FAVORITES_COLLECTION_ID)!.containsStation(stationId);
    }

    getCollection(id: string): RadioCollection | undefined {
        return this.collections.find(
            collection => collection.id === id
        );
    }

    renameCollection(collectionId: string, name: string): void {
        const normalizedName = name.trim();
        this.getCollection(collectionId)?.rename(normalizedName);
    }

    getCollectionName(id: string): string {
        if (id === ALL_STATIONS_COLLECTION_ID) {
            return "All Stations";
        }

        return this.collections.find(
            collection => collection.id === id
        )?.name ?? "";
    }

    getCollectionStations(collectionId: string): RadioStation[] {
        if (collectionId === ALL_STATIONS_COLLECTION_ID) {
            return this.stations;
        }

        const collection = this.getCollection(collectionId);

        if (!collection) {
            return [];
        }

        return collection.stationIds
            .map(id => this.stationsById.get(id))
            .filter((station): station is RadioStation => station !== undefined);
    }

    createCollection(name: string): RadioCollection {
        const normalizedName = name.trim();
        
        const collectionName = normalizedName ||
            `Collection #${this.collections.length.toString()}`;

        const collection = new RadioCollection(
            crypto.randomUUID(),
            collectionName
        );

        this.collections.push(collection);

        return collection;
    }

    addStationToCollection(
        collectionId: string,
        stationId: string
    ): boolean {
        if (!this.stationsById.has(stationId)) {
            return false;
        }
        
        const collection = this.getCollection(collectionId);

        return collection?.addStation(stationId) ?? false;
    }

    removeStationFromCollection(
        collectionId: string,
        stationId: string
    ): boolean {
        const collection = this.getCollection(collectionId);

        return collection?.removeStation(stationId) ?? false;
    }

    toggleStationFromCollection(
        collectionId: string,
        stationId: string
    ): boolean {
        if (!this.stationsById.has(stationId)) {
            return false;
        }

        const collection = this.getCollection(collectionId);

        return collection?.toggleStation(stationId) ?? false;
    }

    getStation(stationId: string): RadioStation | undefined {
        return this.stations.find(
            station => station.id === stationId
        );
    }

    // TODO: ensure favorites on new RadioLibrary
    ensureFavorites(): void {}
}
