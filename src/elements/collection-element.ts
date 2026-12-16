// collection-element.ts

export interface CollectionListItem {
    id: string,
    name: string
}

export function createCollectionElement(
    collection: CollectionListItem,
    onSelect: (collectionId: string) => void,
    onOpenActions: (collection: CollectionListItem) => void,
): HTMLDivElement {

    const element = document.createElement("div");
    element.className = "collection";
    element.tabIndex = 0;

    element.innerHTML = `
        <div class="collection-left">
            <svg viewBox="0 0 512 512"><path d="M16 420a28 28 0 0 0 28 28h424a28 28 0 0 0 28-28V208H16ZM496 124a28 28 0 0 0-28-28H212.84l-48-32H44a28 28 0 0 0-28 28v84h480Z"/></svg>
        </div>

        <div class="collection-content">
            <div class="collection-row-1">
                <span class="collection-title"></span>
                <button class="collection-actions-trigger">...</button>
            </div>
        </div>
    `;

    element.querySelector(".collection-title")!.textContent = collection.name;

    element.dataset.search = [
        collection.name
    ].filter(Boolean).join(" ").toLowerCase();

    element.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(collection.id);
        }
    });

    element.addEventListener("click", () => { onSelect(collection.id); });

    element.querySelector<HTMLButtonElement>(".collection-actions-trigger")
        ?.addEventListener("click", event => {
            event.stopPropagation();
            onOpenActions(collection);
    });

    return element;
}
