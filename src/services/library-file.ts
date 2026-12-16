// library-file.ts
import { RadioLibrary } from '../models/radio-library'
import { libraryFromData, type LibraryData } from './library-serialization';


export async function importLibrary(file: File): Promise<RadioLibrary> {
    const text = await file.text();
    return libraryFromData(JSON.parse(text) as LibraryData);
}
