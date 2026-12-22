/** Pauses the running scan for the rest of each interval */
export class ScanCycle {
    private timer: NodeJS.Timeout | undefined;
    /** Whether the scan is paused between two windows */
    public paused = false;

    public constructor(
        private readonly intervalMs: number,
        private readonly windowMs: number,
        private readonly pause: () => void,
        private readonly resume: () => void,
    ) {}

    /** The scan has started: it pauses after the window. Without a valid interval it goes on. */
    public start(): void {
        this.stop();
        if (this.windowMs > 0 && this.intervalMs > this.windowMs) {
            this.timer = setTimeout(() => this.toggle(), this.windowMs);
        }
    }

    /** The scan has stopped */
    public stop(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.paused = false;
    }

    private toggle(): void {
        this.paused = !this.paused;
        this.timer = setTimeout(() => this.toggle(), this.paused ? this.intervalMs - this.windowMs : this.windowMs);
        if (this.paused) {
            this.pause();
        } else {
            this.resume();
        }
    }
}
