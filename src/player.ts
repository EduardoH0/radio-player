// player.ts
/**
*
* NOTE: (tested on iPhone)
* Safari does not report the failure of a broken .mp3 stream link. 
* It sits in `stalled` audio event, `this.audio.networkState = 2 (still trying) until the
* load timeout fires (on `LOAD_TIMEOUT_MS`).
* A workaround could be handling `stalled` event myself, with a short watchdog,
* since `stalled` event can be legitimate on a slow connection.
*
* e.g.:
* ```ts
*   this.audio.addEventListener("stalled", () => {
*   // create stall timer
*   }
*
*   for (const ev of ["playing", "canplay", "loadeddata"]) {
*      this.audio.addEventListener(ev, () => {
*      // clear stall timer
*   }
*/
import Hls from "hls.js";
import type { RadioStation } from "./models/radio-station";
import { type MetadataService } from "./services/metadata/metadata-service";
import { MarqueeElement } from "./elements/marquee-element";
import type { MediaSessionService } from "./services/media-session";

export type PlayerState = "idle" | "loading" | "playing" | "stopped" | "interrupted";

const LOAD_TIMEOUT_MS = 25000;
const RETRY_DELAYS_MS = [1000, 3000, 6000, 15000, 30000];  // ~ 55s in total
const INTERRUPTION_TIMEOUT_MS = 10 * 60_000;  // 10 minutes


export class Player {
    private readonly audio: HTMLAudioElement;

    private readonly artworkImage: HTMLImageElement;
    private readonly titleElement: HTMLDivElement;
    private readonly subtitleMarquee: MarqueeElement;
    private readonly buttonElement: HTMLButtonElement;
    private readonly buttonIconElement: HTMLImageElement;

    private hls: Hls | null = null;
    private currentStation: RadioStation | null = null;
    private state: PlayerState = "idle";

    private metadataService: MetadataService | null = null;
    private mediaSessionService: MediaSessionService | null = null;
    private nowPlayingTitle: string | null = null;
    private onTitleChange: (title: string, station: string) => void;

    /* Incremented to invalidate any in-flight load. */
    private requestId = 0;
    private retryAttempt = 0;
    private retryTimer: number | undefined;
    private interruptionTimer: number | undefined;

    public constructor(
        metadataService: MetadataService | null,
        mediaSessionService: MediaSessionService | null,
        onTitleChange: (title: string, station: string) => void
    ) {
        this.metadataService = metadataService;
        this.mediaSessionService = mediaSessionService;

        this.onTitleChange = onTitleChange;
        this.audio = new Audio();

        this.artworkImage = 
            document.querySelector<HTMLImageElement>("#player-artwork img")!;
        this.titleElement =
            document.querySelector<HTMLDivElement>("#player-title")!;
        this.subtitleMarquee = new MarqueeElement(
            document.querySelector<HTMLDivElement>("#player-marquee")!
        );
        this.buttonElement =
            document.querySelector<HTMLButtonElement>("#player-btn")!;
        this.buttonIconElement =
            document.querySelector<HTMLImageElement>("#player-btn-icon")!;

        this.buttonElement.addEventListener("click", () => {
            void this.toggle();
        });

        // Failures that happen while loading (corrupt file) or after playback started.
        this.audio.addEventListener("error", () => {
            console.error("Audio error:", this.audio.error);
            this.handleStreamFailure();
        });

        // Call once audio is actually playing.
        this.audio.addEventListener("playing", () => {
            this.mediaSessionService?.activate()
        });
        // "pause" fires right before "ended" when a stream ends; let "ended"
        // handle that case so it can reconnect instead of stopping.
        this.audio.addEventListener("ended", () => {
            console.log("Audio ended");
            this.handleStreamFailure()
        });
        this.audio.addEventListener("pause", () => {
            if (this.audio.ended) return;
            // OS paused it, e.g. a phone call
            // if (this.state === "playing") this.stop()
            // Our own pauses always change `state` first, so a pause while
            // "playing" came from the OS (e.g. whatsapp audio, phone call...)
            if (this.state === "playing") this.interrupt()
        });
        
        // Browser (Android) resumes the element itself when it gets audio
        // focus back. The buffered audio is stale, so reconnect to the live
        // stream.
        this.audio.addEventListener("play", () => {
            if (this.state === "interrupted" && this.currentStation) {
                void this.play(this.currentStation);
            }
        });

        this.updateUi();
    }

    public async play(station: RadioStation, isRetry: boolean = false): Promise<boolean> {
        if (!isRetry) this.retryAttempt = 0;
        this.stop();  // IMPORTANT: reset all before moving forward
        const id = this.requestId;

        this.currentStation = station;
        this.nowPlayingTitle = null;
        this.state = "loading";
        this.updateUi();

        try {
            await this.withTimeout(this.loadStation(station), LOAD_TIMEOUT_MS);
            if (id !== this.requestId) return false;  // superseded or cancelled
            this.state = "playing";
            this.retryAttempt = 0;  // connected again: next drop gets a fresh set of retries
            this.updatePlaybackControls();
            return true;
        } catch (error) {
            if (id !== this.requestId) return false; // stale, ignore (e.g. AbortError)
            console.log(`Error loading station: ${error}`);
            if (this.retryAttempt > 0) {
                this.scheduleReconnect();  // a retry failed, try the next delay
            } else {
                this.stop();  // first load failed, likely a bad URL
            }
            return false;
        }
    }

    /** The OS took audio away temporarily. Keep the element attached so it can resume it. */
    private interrupt(): void {
        this.state = "interrupted";
        this.halt(true);  // keep session, so browser has something to resume
        // set time to stop audio on long interruptions (e.g. long phone call)
        this.interruptionTimer = window.setTimeout(() => {
            if (this.state === "interrupted") this.stop();
        }, INTERRUPTION_TIMEOUT_MS);
    }

    public stop(): void {
        // From "playing": keep the element attached so the OS media session (?)
        // survives (Android/iOS). Resuming goes through play(), which reconnects.
        // From "loading": tear down, or a pending hls.js load could start audio
        // later.
        const keepSession = this.state === "playing";
        this.state = "stopped";
        this.halt(keepSession);
    }

    public reset(): void {
        this.state = "idle";
        this.currentStation = null;
        this.halt(false);
        this.mediaSessionService?.clear();
    }

    public async toggle(): Promise<void> {
        if (!this.currentStation) {
            return;
        }

        // Tapping while loading cancels the load.
        if (this.state === "playing" || this.state === "loading") {
            this.stop();
            return;
        }

        await this.play(this.currentStation);
    }

    /** The stream died (network error, server closed it, fatal HLS error). */
    private handleStreamFailure(): void {
        const retrying = this.state === "loading" && this.retryAttempt > 0;
        if (this.state === "playing" || retrying) {
            this.scheduleReconnect();
        } else if (this.state === "loading") {
            this.stop();
        }
    }

    private scheduleReconnect(): void {
        const station = this.currentStation;
        const delay = RETRY_DELAYS_MS[this.retryAttempt];

        if (!station || delay === undefined) {
            // Out of retries
            this.retryAttempt = 0;
            this.stop();
            return;
        }

        this.retryAttempt++;
        this.stop();  // drop the dead stream; increases `requestId`
        this.state = "loading";
        this.updateUi();

        const id = this.requestId;
        this.retryTimer = window.setTimeout(() => {
            // The user pressed the button or switched station meanwhile.
            if (id !== this.requestId) return;
            void this.play(station, true);
        }, delay);
    }
    
    /** Cancels any pending load, releases the stream, udpates UI. */
    private halt(keepSession: boolean): void {
        this.requestId++;
        if (keepSession) {
            this.releaseStream();
        } else {
            this.clearSource();
        }
        this.nowPlayingTitle = null;
        this.metadataService?.stop();
        // `requestId` already protects from racing, but better to clean timers
        window.clearTimeout(this.retryTimer);
        window.clearTimeout(this.interruptionTimer);
        this.updateUi();
    }

    /** Stops audio and network, but leaves the source attached **/
    private releaseStream(): void {
        this.hls?.stopLoad();
        this.audio.pause();
    }

    private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const time = window.setTimeout(
                () => reject(new Error("Timed out loading station")),
                ms
            );
            promise
                .then(resolve, reject)
                .finally(() => window.clearTimeout(time));
        });
    }

    private async loadStation(station: RadioStation): Promise<void> {
        this.clearSource();

        if (this.isHlsUrl(station.url)) {
            await this.loadHls(station.url);
            return;
        }

        // NOTE: just works for ICY, HLS will need its own implementation...
        this.metadataService?.start(
            station.url,
            (title) => {
                this.nowPlayingTitle = title;
                this.updateSubtitle();
                this.onTitleChange(title, station.title);
            }
        );

        this.audio.src = station.url;
        await this.audio.play();
    }

    private async loadHls(url: string): Promise<void> {
        if (this.shouldUseNativeHls()) {
            this.audio.src = url;
            await this.audio.play();
            return;
        }

        if (Hls.isSupported()) {
            await this.loadHlsWithLibrary(url);
            return;
        }

        // Returns "probably", "maybe", or ""
        // Does not reliably indicate actual HLS support.
        // Browser detection through userAgent is a better strategy.
        if (this.audio.canPlayType("application/vnd.apple.mpegurl",)) {
            this.audio.src = url;
            await this.audio.play();
            return;
        }

        throw new Error("HLS playback is not supported by this browser.");
    }

    private shouldUseNativeHls(): boolean {
        const isAppleMobileDevice =
            /iPad|iPhone|iPod/.test(navigator.userAgent);

        return (
            isAppleMobileDevice &&
            this.audio.canPlayType("application/vnd.apple.mpegurl") !== ""
        );
    }

    private loadHlsWithLibrary(url: string,): Promise<void> {
        return new Promise((resolve, reject) => {
            const hls = new Hls({ liveDurationInfinity: true });
            let settled = false;

            this.hls = hls;
            hls.attachMedia(this.audio);

            hls.on(Hls.Events.MEDIA_ATTACHED, () => {
                hls.loadSource(url);
            });

            hls.on(Hls.Events.MANIFEST_PARSED, async () => {
                try {
                    await this.audio.play();
                    settled = true;
                    resolve();
                } catch (error) {
                    settled = true;
                    reject(error);
                }
            });

            hls.on(Hls.Events.ERROR, (_, data) => {
                console.error("HLS error:", data);
                if (!data.fatal) return;

                if (!settled) {
                    settled = true;
                    reject(new Error(`HLS error: ${data.details}`));
                } else {
                    // Died after playback had already started.
                    // Promise would have resolved already, so we have to handle the reset manually.
                    this.handleStreamFailure();
                }
            });
        });
    }

    private clearSource(): void {
        this.hls?.destroy();
        this.hls = null;

        this.audio.pause();
        this.audio.removeAttribute("src");
        this.audio.load(); // actually aborts the request and rejects a pending play()
    }

    private isHlsUrl(url: string): boolean {
        return url.toLowerCase().includes(".m3u8");
    }

    private updateUi(): void {
        this.updateStationInfo();
        this.updatePlaybackControls();
    }

    private updateStationInfo(): void {
        this.artworkImage.src = this.currentStation?.artwork ?? `${import.meta.env.BASE_URL}icons/icon-192.png`;
        this.titleElement.textContent = this.currentStation?.title ?? "...";
        this.updateSubtitle();
    }

    private updatePlaybackControls(): void {
        let icon: string;
        switch (this.state) {
            case "playing":
                icon = "pause.svg";
                break;
            case "stopped":
                icon = "play.svg";
                break;
            case "interrupted":
                icon = "play.svg";
                break;
            case "loading":
                icon = "radio-van.svg";
                break;
            default:
                icon = "";
                break;
        }
        this.mediaSessionService?.setState(this.state);

        this.buttonIconElement.src = `${import.meta.env.BASE_URL}icons/${icon}`;

        this.buttonElement.disabled = this.currentStation === null;
        this.buttonElement.dataset.state = this.state;
    }

    private updateSubtitle(): void {
        const text = this.nowPlayingTitle ??
            this.currentStation?.tags?.join(" · ") ?? "";
        if (text !== this.subtitleMarquee.getText()) {
            this.subtitleMarquee.setText(text);
        }
        if (this.currentStation) {
            this.mediaSessionService?.setNowPlaying(
                this.currentStation,
                this.nowPlayingTitle
            );
        }
    }
}
