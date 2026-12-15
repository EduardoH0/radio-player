// radio-station.ts


export interface RadioStation {
    id: string;
    title: string;
    url: string;
    country?: string;
    quality?: string;
    tags?: string[];
    artwork?: string;
}
