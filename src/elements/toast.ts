// toast.ts
export type ToastType = "info" | "error";


export class Toast {
    private readonly root: HTMLDivElement;
    private hideTimer: number | undefined;

    constructor() {
        this.root = document.createElement("div");
        this.root.className = "toast";
        this.root.setAttribute("role", "status");
        document.body.append(this.root);
    }

    show(
        message: string,
        type: ToastType = "info",
        durationMs: number = 2000
    ): void {
        window.clearTimeout(this.hideTimer);

        // Clear first so the same message twice is announced again
        this.root.textContent = "";
        this.root.dataset.type = type;

        requestAnimationFrame(() => {
            this.root.textContent = message;
            this.root.classList.add("visible");
        });

        this.hideTimer = window.setTimeout(() => {
            this.root.classList.remove("visible");
        }, durationMs);
    }
}
