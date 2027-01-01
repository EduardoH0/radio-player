// router.ts
import type { ViewMode } from "./views/view-manager";

export type Route =
    | { view: Exclude<ViewMode, "collection" | "station"> }
    | { view: "collection", id: string }
    | { view: "station", id: string | null };  // null: new station
    ;

export function parseRoute(hash: string): Route {
    // Remove initial `#` and optional `/`, split and remove URL-encoded chars
    const [view, id] = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    switch(view) {
        case "library":
        case "history":
            return { view: view };
        case "collection":
            return id ? { view, id } : { view: "library" };
        case "station":
            return { view, id: id && id !== "new" ? id : null };
        default:
            return { view: "favorites" };
    }
}

export function routeToHash(route: Route): string {
    switch(route.view) {
        case "collection":
            return `#collection/${encodeURIComponent(route.id)}`;
        case "station":
            return `#station/${route.id ? encodeURIComponent(route.id) : "new"}`;
        default:
            return `#/${route.view}`;
    }
}


export class Router {
    private readonly onRoute: (route: Route) => void;

    constructor(onRoute: (route: Route) => void) {
        this.onRoute = onRoute;

        // Fires on back/forward, manual URL edits, and go().
        window.addEventListener("hashchange", () => {
            this.onRoute(this.current);
        });
    }

    get current(): Route {
        return parseRoute(location.hash);
    }

    /** New history entry. Setting the same hash does nothing. */
    go(route: Route): void {
        const hash = routeToHash(route);
        if (hash !== location.hash) location.hash = hash;
    }

    /** Same entry (redirects, initial load). replaceState fires no event, so
    * apply manually. */
    replace(route: Route): void {
        history.replaceState(history.state, "", routeToHash(route));
        this.onRoute(route);
    }

    /** Render whatever the URL says on load, and normalize "" -> "#/favorites". */
    start(): void {
        this.replace(this.current);
    }
}
