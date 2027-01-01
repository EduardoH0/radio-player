// collection-list-view.ts
import {
    type CollectionListItem,
    createCollectionElement
} from "../elements/collection-element";


export class CollectionListView {
    private readonly container: HTMLDivElement;
    private readonly addButton: HTMLButtonElement;
    private readonly onSelect: (collectionId: string) => void;
    private readonly onOpenActions: (collection: CollectionListItem) => void;

    private query: string = "";

    constructor(
        container: HTMLDivElement,
        onSelect: (collectionId: string) => void,
        onOpenActions: (collection: CollectionListItem) => void,
        onAdd: () => void,
    ) {
        this.container = container;
        this.onSelect = onSelect;
        this.onOpenActions = onOpenActions;

        this.addButton = document.querySelector<HTMLButtonElement>("#library-add-btn")!;
        this.addButton.addEventListener("click", () => { onAdd(); });
    }

    render(collections: CollectionListItem[]): void {
        this.container.replaceChildren();

        for (const collection of collections) {
            const element = createCollectionElement(
                collection,
                this.onSelect,
                this.onOpenActions
            );

            element.dataset.collectionId = collection.id;

            this.container.append(element);
        }

        // Apply current filter, if any, on render
        this.filter(this.query);
    }

    filter(query: string): void {
        this.query = query.trim().toLowerCase();
        const tokens = this.query.split(/\s+/).filter(Boolean);

        this.container.querySelectorAll<HTMLElement>(".collection").forEach(el => {
            const words = (el.dataset.search ?? "").split(/\s+/);

            el.hidden = !tokens.every(token =>
                words.some(word => word.startsWith(token))
            );
        });
    }

}

export function setActiveCollection(collectionId: string | null): void {
    document.querySelector(".collection.active")?.classList.remove("active");

    if (!collectionId) {
        return;
    }

    document.querySelector(`[data-collection-id="${collectionId}"]`)
        ?.classList.add("active");
}
