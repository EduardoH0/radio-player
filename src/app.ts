// app.ts
import { Player } from './player';
import { type Route, Router } from './router';

import { LibraryAuthError, LibraryConflictError } from './services/library-repository';
import { isApiConfigured } from './services/api-client';
import { isSignedIn, signIn, signOut } from './services/session';

import {
    ALL_STATIONS_COLLECTION_ID,
    FAVORITES_COLLECTION_ID,
    RadioLibrary
} from './models/radio-library';
import type { RadioStation } from './models/radio-station';
import type { CollectionListItem } from './elements/collection-element';

import type { LibraryRepository } from './services/library-repository';
import { attachImportControl } from './services/import-control';
import { loadHistory, saveHistory } from './services/storage';

import { MetadataService } from './services/metadata/metadata-service';
import { startIcyReader } from './services/metadata/icy-reader';
import { startWorkerSse } from './services/metadata/worker-sse-reader';

import { MediaSessionService } from './services/media-session';

import { ViewManager } from './views/view-manager';
import { StationListView, setActiveStation } from './views/station-list-view';
import { CollectionListView, setActiveCollection } from './views/collection-list-view';
import { HistoryView } from './views/history-view';
import { StationEditorView } from './views/station-editor-view';
import type { StationDraft } from './views/station-fields';

import { type SheetAction, ActionSheet } from './elements/action-sheet';
import { ConfirmationDialog } from './elements/confirmation-dialog';
import { InputDialog } from './elements/input-dialog';
import { Toast } from './elements/toast';
import { TopBar } from './elements/top-bar';

import { PlayHistory } from './models/play-history';

import { uploadImage } from './services/image-upload';


export class App {
    private readonly player: Player;
    private readonly router: Router;
    private readonly viewManager: ViewManager;
    private readonly actionSheet: ActionSheet;
    private readonly confirmationDialog: ConfirmationDialog;
    private readonly inputDialog: InputDialog;
    private readonly toast: Toast;
    private readonly topBar: TopBar;
    private readonly libraryRepository: LibraryRepository;
    private readonly metadataService: MetadataService | null;
    private readonly mediaSessionService: MediaSessionService | null;

    private readonly favoritesView: StationListView;
    private readonly collectionStationsView: StationListView;
    private readonly libraryView: CollectionListView;
    private readonly historyView: HistoryView;
    private readonly stationEditorView: StationEditorView;

    private library: RadioLibrary;
    private history: PlayHistory;
    private activeStationId: string | null = null;
    private activeCollectionId: string | null = null;
    private openCollectionId: string | null = null;
    private reloading: boolean = false;
    private openImportPicker: () => void;

    constructor(libraryRepository: LibraryRepository) {
        this.libraryRepository = libraryRepository;
        this.router = new Router(route => this.applyRoute(route));

        this.metadataService = new MetadataService(
            [startIcyReader, startWorkerSse]
        );
        this.mediaSessionService = MediaSessionService.isSupported()
            ? new MediaSessionService()
            : null;
        this.player = new Player(
            this.metadataService,
            this.mediaSessionService,
            (title, station) => {
                const entry = this.history.add(title, station);
                if (!entry) return;
                saveHistory(this.history);
                this.historyView.prepend(entry);
            }
        );
        this.mediaSessionService?.setHandlers({
            play: () => void this.player.toggle(),
            stop: () => this.player.stop(),
            next: () => void this.playAdjacent(1),
            previous: () => void this.playAdjacent(-1)
        })

        this.viewManager = new ViewManager();
        this.actionSheet = new ActionSheet();
        this.confirmationDialog = new ConfirmationDialog();
        this.inputDialog = new InputDialog();
        this.toast = new Toast();
        this.library = new RadioLibrary([], []);
        this.history = loadHistory();

        this.topBar = new TopBar(
            document.querySelector<HTMLSpanElement>("#top-nav-info-text")!,
            document.querySelector<HTMLButtonElement>("#top-nav-search-btn")!,
            document.querySelector<HTMLDivElement>("#top-nav-search-field")!,
            document.querySelector<HTMLInputElement>("#top-nav-search-input")!,
            document.querySelector<HTMLButtonElement>("#top-nav-clear-search-btn")!,
            query => { this.viewManager.activeView?.filter?.(query); }
        );

        this.favoritesView = new StationListView(
            document.querySelector<HTMLElement>("#favorite-view-title")!,
            document.querySelector<HTMLDivElement>("#favorite-stations")!,
            station => { void this.selectStation(station); },
            station => { this.openStationMenu(station, { inCollectionId: null }) }
        );

        this.collectionStationsView = new StationListView(
            document.querySelector<HTMLElement>("#collection-view-title")!,
            document.querySelector<HTMLDivElement>("#collection-stations")!,
            station => { void this.selectStation(station); },
            station => { this.openStationMenu(station, { inCollectionId: this.openCollectionId }) },
            document.querySelector<HTMLDivElement>("#collection-view-content"),
            () => this.syncTopBar()
        );

        this.libraryView = new CollectionListView(
            document.querySelector<HTMLDivElement>("#collections")!,
            collectionId => { void this.selectCollection(collectionId); } ,
            collection => { this.openCollectionMenu(collection) },
            () => { this.openLibraryAddMenu(); }
        );

        this.historyView = new HistoryView(
            document.querySelector<HTMLElement>("#history-view-title")!,
            document.querySelector<HTMLDivElement>("#history-entries")!,
            (ok) => this.toast.show(
                ok ? "Title copied" : "Error copying title",
                ok ? "info" : "error"
            ),
            document.querySelector<HTMLDivElement>("#history-view-content"),
            () => this.syncTopBar()
        );

        this.stationEditorView = new StationEditorView(
            document.querySelector<HTMLElement>("#station-view-title")!,
            document.querySelector<HTMLFormElement>("#station-form")!,
            {
                onSave: (draft, original) => { this.saveStation(draft, original); },
                onCancel: () => { history.back(); },
                onTestStream: (url, title) => this.player.play({ id: "preview", title, url }),
                confirmSaveUntested: () => this.confirmationDialog.open({
                    title: "Stream didn't play",
                    message: "Save the station anyway?",
                    confirmText: "Save",
                }),
                uploadArtwork: isSignedIn() ? uploadImage : undefined,
                onArtworkUploadFailed: () => this.toast.show("Image upload failed", "error"),
            }
        );

        this.viewManager.register("favorites", this.favoritesView);
        this.viewManager.register("collection", this.collectionStationsView);
        this.viewManager.register("library", this.libraryView);
        this.viewManager.register("history", this.historyView);
        this.viewManager.register("station", this.stationEditorView);

        this.viewManager.onShow = () => {
            this.topBar.closeSearch();
            this.topBar.setSearchAvailable(Boolean(this.viewManager.activeView?.filter));
            this.syncTopBar();
        }

        this.attachNavigation();

        this.openImportPicker = attachImportControl(library => {
            this.library = library;
            this.persistLibrary();
            this.reset();
            this.router.replace({ view: "favorites" });
        });

        const accountBtn = document.querySelector<HTMLButtonElement>("#account-btn");
        if (accountBtn) {
            accountBtn.hidden = !isApiConfigured();  // nothing to show without an API
            accountBtn?.classList.toggle("signed-in", isSignedIn());
            accountBtn?.addEventListener("click", () => { this.openAccountMenu(); });
        }
    }

    async start(): Promise<void> {
        this.library = await this.libraryRepository.load();
        this.reset();
        this.router.start();
    }

    private openAccountMenu(): void {
        const action: SheetAction = isSignedIn()
            ? { 
                id: "sign-out",
                label: "Sign out",
                icon: `${import.meta.env.BASE_URL}icons/logout.svg`
            }
            : {
                id: "sign-in",
                label: "Sign in",
                icon: `${import.meta.env.BASE_URL}icons/login.svg`
            };

        this.actionSheet.open([action], actionId => {
            this.actionSheet.close();
            if (actionId === "sign-out") signOut();
            else void this.promptSignIn();
        });
    }

    private async promptSignIn(): Promise<void> {
        const token = await this.inputDialog.open({
            title: "Sign in",
            placeholder: "API token",
            confirmText: "Sign in",
        });
        if (!token) return;

        try {
            if (!await signIn(token)) this.toast.show("Invalid token", "error");
        } catch {
            this.toast.show("Could not reach the server", "error");
        }
    }

    private openLibraryAddMenu(): void {
        const actions: SheetAction[] = [
            {
                id: "new-collection",
                label: "New collection",
                icon: `${import.meta.env.BASE_URL}icons/folder.svg`
            },
            {
                id: "add-station",
                label: "Add station",
                icon: `${import.meta.env.BASE_URL}icons/radio-antenna.svg`
            },
            {
                id: "import-library",
                label: "Import library",
                icon: `${import.meta.env.BASE_URL}icons/library.svg`
            },
        ];

        this.actionSheet.open(actions, actionId => {
            this.actionSheet.close();
            switch (actionId) {
                case "new-collection": void this.promptNewCollection(); break;
                case "add-station": this.router.go({ view: "station", id: null }); break;
                case "import-library": void this.confirmImport(); break;
            }
        });
    }

    private async promptNewCollection(): Promise<void> {
        const name = await this.inputDialog.open({
            title: "New collection",
            placeholder: "Collection name",
            confirmText: "Create",
        });
        if (name === null) return;

        this.library.createCollection(name);
        this.persistLibrary();
        this.renderLibrary();
    }

    private async confirmImport(): Promise<void> {
        const confirmed = await this.confirmationDialog.open({
            title: "Import library?",
            message: "This replaces your current library. It can't be undone.",
            confirmText: "Import",
        });
        if (confirmed) this.openImportPicker();
    }

    private async playAdjacent(step: 1 | -1): Promise<void> {
        const stations = this.library.getCollectionStations(
            this.activeCollectionId ?? FAVORITES_COLLECTION_ID
        );
        if (stations.length === 0) return;
        const index = stations.findIndex((station) => station.id === this.activeStationId);
        const next = stations[(index + step + stations.length) % stations.length];
        await this.selectStation(next);
    }

    private syncTopBar(): void {
        this.topBar.setTitle(this.viewManager.activeView?.compactTitle ?? null);
    }

    private persistLibrary(): void {
        this.libraryRepository.save(this.library).catch((error: unknown) => {
            if (error instanceof LibraryConflictError) {
                this.toast.show("Library changed on another device. Reloaded.", "error", 3000);
                void this.reloadLibrary();
                return;
            }
            if (error instanceof LibraryAuthError) {
                signOut();
                return;
            }
            console.error("Failed to save library", error);
            this.toast.show("Could not save changes", "error");
        });
    }

    private async reloadLibrary(): Promise<void> {
        if (this.reloading) return;  // several queued saves can fail the same way
        this.reloading = true;
        try {
            this.library = await this.libraryRepository.load();
            this.reset();
            this.router.replace({ view: "favorites" });
        } catch (error) {
            if (error instanceof LibraryAuthError) {
                signOut();
                return
            }
            console.error("Failed to reload library", error);
            this.toast.show("Could not reload library", "error");
        } finally {
            this.reloading = false;
        }
    }

    private saveStation(draft: StationDraft, original: RadioStation | null): void {
        const { title, url } = draft;
        if (!title || !url ) return;  // the form's `required` already guarantess both

        const station: RadioStation = {
            ...draft,
            id: original?.id ?? crypto.randomUUID(),
            title,
            url,
        };
        if (original) this.library.updateStation(station);
        else this.library.addStation(station);

        this.persistLibrary();
        this.renderFavorites();
        this.renderLibrary();
        if (this.openCollectionId) this.renderCollection(this.openCollectionId);
        history.back();
    }

    private attachNavigation(): void {
        document.querySelector<HTMLButtonElement>("#library-view-btn")
            ?.addEventListener("click", () => { this.handleLibraryClick(); });

        document.querySelector<HTMLButtonElement>("#favorite-view-btn")
            ?.addEventListener("click", () => this.router.go({ view: "favorites" }));

        document.querySelector<HTMLButtonElement>("#history-view-btn")
            ?.addEventListener("click", () => this.router.go({ view: "history" }));
    }

    private reset(): void {
        this.activeStationId = null;
        this.activeCollectionId = null;
        this.openCollectionId = null;

        this.renderFavorites();
        this.renderLibrary();
        this.renderHistory();
    }

    private applyRoute(route: Route): void {
        switch (route.view) {
            case "favorites":
                this.activeCollectionId = null;
                break;
            case "collection":
                if (!this.collectionExists(route.id)) {
                    this.router.replace({ view: "library" });  // deleted / other device
                    return;
                }
                this.openCollection(route.id);
                break;
            case "station":
                const station = route.id ? this.library.getStation(route.id) : null;
                if (route.id && !station) {
                    this.router.replace({ view: "library" });  // deleted / other device
                    return;
                }
                this.stationEditorView.open(station ?? null);
                break;
        }
        this.viewManager.show(route.view);
    }

    private collectionExists(id: string): boolean {
        return id === ALL_STATIONS_COLLECTION_ID
            || this.library.userCollections.some(collection => collection.id === id);
    }

    private handleLibraryClick(): void {
        if (this.viewManager.mode === "collection") {
            this.openCollectionId = null;
            this.router.go({ view: "library" });
        } else if (this.openCollectionId) {
            this.router.go({ view: "collection", id: this.openCollectionId });
        } else {
            this.router.go({ view: "library" });
        }
    }

    private renderFavorites(): void {
        this.favoritesView.render(
            this.library.getCollectionStations(FAVORITES_COLLECTION_ID),
            this.activeStationId,
            "Favorites"
        );
    }

    private renderCollection(collectionId: string): void {
        this.collectionStationsView.render(
            this.library.getCollectionStations(collectionId),
            this.activeStationId,
            this.library.getCollectionName(collectionId)
        );
    }

    private renderLibrary(): void {
        const allCollections: CollectionListItem[] = [
            { id: ALL_STATIONS_COLLECTION_ID, name: "All stations" },
            ...this.library.userCollections,
        ];
        this.libraryView.render(allCollections);
    }

    private renderHistory(): void {
        this.historyView.render(this.history.historyEntries);
    }

    private async selectStation(station: RadioStation): Promise<void> {
        try {
            this.activeStationId = station.id;
            setActiveStation(station.id);
            setActiveCollection(this.activeCollectionId);

            await this.player.play(station);
        } catch (error) {
            console.error(`Could not play "${station.title}"`, error);
        }
    }

    private selectCollection(collectionId: string): void {
        this.router.go({ view: "collection", id: collectionId });
    }

    private openCollection(collectionId: string): void {
        const isNew = this.openCollectionId !== collectionId;
        this.openCollectionId = collectionId;
        this.renderCollection(collectionId);
        // Back/forward into the same collection keeps the scroll
        if (isNew) this.collectionStationsView.resetScroll();
        this.activeCollectionId = collectionId;
    }

    private openCollectionMenu(
        collection: CollectionListItem
    ): void {
        const actions: SheetAction[] = [];

        if (collection.id !== ALL_STATIONS_COLLECTION_ID) {
            actions.push({
                id: "rename-collection",
                label: "Rename collection",
                icon: `${import.meta.env.BASE_URL}icons/edit.svg`
            }, 
            {
                id: "delete-collection",
                label: "Delete collection",
                icon: `${import.meta.env.BASE_URL}icons/trash.svg`
            });
        }

        this.actionSheet.open(actions, actionId => {
            this.handleCollectionAction(actionId, collection);
        });

    }

    async handleCollectionAction(
        actionId: string,
        collection: CollectionListItem,
    ): Promise<void> {
        switch (actionId) {
            case "rename-collection": {
                const name = await this.inputDialog.open({
                    title: "Rename collection",
                    placeholder: "Collection name",
                    confirmText: "Rename"
                });

                if (name === null) {
                    return;
                }

                this.library.renameCollection(collection.id, name);
                this.actionSheet.close();
                break
            }
            case "delete-collection": {
                const confirmed = await this.confirmationDialog.open({
                    title: "Delete collection?",
                    message: "Are you sure you want to delete?",
                    confirmText: "Delete"
                });

                if (!confirmed) {
                    break
                }

                this.library.deleteCollection(collection.id);
                this.actionSheet.close();

                if (this.activeCollectionId == collection.id) {
                    this.activeCollectionId = null;
                }

                break

            }
            default: {
                this.actionSheet.close();
                return;
            }
        }
        this.persistLibrary();
        this.renderLibrary();
    }

    private openStationMenu(
        station: RadioStation,
        context: { inCollectionId: string | null }
    ): void {
        const isFavorite = this.library.isFavorite(station.id); 

        const actions: SheetAction[] = [
            {
                id: "edit-station",
                label: "Edit station",
                icon: `${import.meta.env.BASE_URL}icons/edit.svg`
            },
            {
                id: "toggle-favorite",
                label: isFavorite ? "Remove from favorites" : "Add to favorites",
                icon: isFavorite
                    ? `${import.meta.env.BASE_URL}icons/star-negative.svg`
                    : `${import.meta.env.BASE_URL}icons/star.svg`
            },
            {
                id: "add-to-collection",
                label: "Add to collection...",
                icon: `${import.meta.env.BASE_URL}icons/folder.svg`
            },
        ]

        if (context.inCollectionId && context.inCollectionId !== ALL_STATIONS_COLLECTION_ID) {
            actions.push({
                id: "remove-from-collection",
                label: "Remove from this collection",
                icon: `${import.meta.env.BASE_URL}icons/folder-negative.svg`
            });
        }

        actions.push({
            id: "delete-station",
            label: "Delete station",
            icon: `${import.meta.env.BASE_URL}icons/trash.svg`
        });

        this.actionSheet.open(actions, actionId => {
            this.handleStationAction(actionId, station, context);
        });
    }

    async handleStationAction(
        actionId: string,
        station: RadioStation,
        context: { inCollectionId: string | null }    
    ): Promise<void> {
        switch (actionId) {
            case "edit-station": {
                this.actionSheet.close();
                this.router.go({ view: "station", id: station.id });
                return;
            }
            case "toggle-favorite": {
                this.library.toggleStationFromCollection(
                    FAVORITES_COLLECTION_ID,
                    station.id
                );
                this.actionSheet.close();
                break;
            }
            case "add-to-collection": {
                this.openCollectionPicker(station);
                return;
            }
            case "remove-from-collection": {
                if (context.inCollectionId) {
                    this.library.toggleStationFromCollection(
                        context.inCollectionId,
                        station.id
                    );
                }
                this.actionSheet.close();
                break;
            }
            case "delete-station": {
                const confirmed = await this.confirmationDialog.open({
                    title: "Delete station?",
                    message: "Are you sure you want to delete?",
                    confirmText: "Delete"
                });

                if (!confirmed) {
                    break
                }

                this.library.deleteStation(station.id);
                this.actionSheet.close();

                if (this.activeStationId === station.id) {
                    this.activeStationId = null;
                    this.activeCollectionId = null;

                    this.player.reset();
                }
                break
            }
            default: {
                this.actionSheet.close();
                return;
            }
        }

        this.persistLibrary();
        this.renderFavorites();
        this.renderLibrary();
        if (this.openCollectionId) {
            this.renderCollection(this.openCollectionId);
        }
    }

    openCollectionPicker(station: RadioStation): void {
        const actions: SheetAction[] = this.library.userCollections.map(collection => (
            {
                id: collection.id,
                label: collection.name,
                icon: collection.containsStation(station.id)
                    ? `${import.meta.env.BASE_URL}icons/checkmark.svg`
                    : undefined,
            }
        ));

        this.actionSheet.open(actions, collectionId => {
            this.library.toggleStationFromCollection(collectionId, station.id);
            this.persistLibrary();

            if (this.openCollectionId) {
                this.renderCollection(this.openCollectionId);
            }

            this.actionSheet.close();
        });
    }
}
