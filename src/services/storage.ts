// storage.ts
import { RadioLibrary } from '../models/radio-library'
import { PlayHistory } from "../models/play-history";
import type { HistoryEntry } from "../models/history-entry";
import { libraryFromData, libraryToData, type LibraryData } from './library-serialization';

const LIBRARY_STORAGE_KEY = "radio-player-library";
const HISTORY_STORAGE_KEY = "radio-player-history";

interface LoadedHistoryData {
    entries?: HistoryEntry[]
}

export function loadLibrary(): RadioLibrary {
    const value = localStorage.getItem(LIBRARY_STORAGE_KEY);
    return value
        ? libraryFromData(JSON.parse(value) as LibraryData)
        : new RadioLibrary([], []);
}

export function saveLibrary(library: RadioLibrary): void {
    localStorage.setItem(
        LIBRARY_STORAGE_KEY,
        JSON.stringify(libraryToData(library)),
    );
}

export function loadHistory(): PlayHistory {
    const value = localStorage.getItem(HISTORY_STORAGE_KEY);

    if (!value) {
        return new PlayHistory([]);
    }

    const data = JSON.parse(value) as LoadedHistoryData;

    const history = new PlayHistory(data.entries ?? [])
    history.prune();
    return history
}

export function saveHistory(history: PlayHistory): void {
    localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify({ entries: history.entries })
    );
}
