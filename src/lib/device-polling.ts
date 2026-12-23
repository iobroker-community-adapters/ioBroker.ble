/** Asks devices for values they do not advertise, now and then while they are received */

export interface PollingOptions {
    /** Completes the warning "Could not <what> <device>" */
    what: string;
    /** Time between two successful reads */
    intervalMs: number;
    /** Time until the next try after a failed one */
    retryMs: number;
}

/** A read failed for a reason that does not go away by itself: it is not tried again */
export class PermanentError extends Error {}

export class DevicePolling {
    /** The enabled devices and when they are due */
    private readonly due = new Map<string, number>();
    /** Gateways have few connections: one device after the other */
    private queue = Promise.resolve();

    public constructor(
        private readonly read: (deviceId: string) => Promise<void>,
        private readonly warn: (message: string) => void,
        private readonly options: PollingOptions,
        private readonly now: () => number = Date.now,
    ) {}

    /**
     * Switches the reading of a device on or off
     *
     * @param deviceId the ID of the device
     * @param enabled whether to read it
     */
    public configure(deviceId: string, enabled: boolean): void {
        if (!enabled) {
            this.due.delete(deviceId);
        } else if (!this.due.has(deviceId)) {
            this.due.set(deviceId, 0);
        }
    }

    /**
     * A packet of a device was received, so it is in range now
     *
     * @param deviceId the ID of the device
     */
    public observe(deviceId: string): void {
        const due = this.due.get(deviceId);
        if (due === undefined || this.now() < due) {
            return;
        }
        this.due.set(deviceId, Infinity);
        this.queue = this.queue.then(async () => {
            if (!this.due.has(deviceId)) {
                return;
            }
            let wait = this.options.intervalMs;
            try {
                await this.read(deviceId);
            } catch (e) {
                wait = e instanceof PermanentError ? Infinity : this.options.retryMs;
                this.warn(`Could not ${this.options.what} ${deviceId}: ${(e as Error).message}`);
            }
            if (this.due.has(deviceId)) {
                this.due.set(deviceId, this.now() + wait);
            }
        });
    }

    /** Forgets all devices */
    public stop(): void {
        this.due.clear();
    }

    /** Resolves when the reads that were started have ended */
    public idle(): Promise<void> {
        return this.queue;
    }
}
