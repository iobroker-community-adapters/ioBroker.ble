/** Notices that a scan does not deliver anything anymore */
export class ScanWatchdog {
    private timer: unknown;

    public constructor(
        private readonly timers: {
            setTimeout(callback: () => void, ms: number): unknown;
            clearTimeout(timer: any): void;
        },
        private readonly timeoutMs: number,
        private readonly onInactive: () => void,
        private readonly now: () => number = Date.now,
    ) {}

    private lastSeen = 0;

    /** Starts the countdown, also again after it has expired */
    public start(): void {
        this.stop();
        this.lastSeen = this.now();
        this.schedule(this.timeoutMs);
    }

    /** Something was received */
    public seen(): void {
        // only the time: a new timer for every advertisement would be wasteful
        this.lastSeen = this.now();
    }

    /** Cancels the countdown */
    public stop(): void {
        if (this.timer !== undefined) {
            this.timers.clearTimeout(this.timer);
            this.timer = undefined;
        }
    }

    private schedule(ms: number): void {
        this.timer = this.timers.setTimeout(() => {
            this.timer = undefined;
            const remaining = this.lastSeen + this.timeoutMs - this.now();
            if (remaining > 0) {
                this.schedule(remaining);
            } else {
                this.onInactive();
            }
        }, ms);
    }
}
