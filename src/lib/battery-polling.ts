/** Reads the battery of the devices that have to be asked for it, now and then while they are received */

const INTERVAL_MS = 24 * 3600_000;
const RETRY_MS = 15 * 60_000;

export class BatteryPolling {
    /** The enabled devices and when they are due */
    private readonly due = new Map<string, number>();
    /** Gateways have few connections: one device after the other */
    private queue = Promise.resolve();

    public constructor(
        private readonly read: (deviceId: string) => Promise<void>,
        private readonly warn: (message: string) => void,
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
            let wait = INTERVAL_MS;
            try {
                await this.read(deviceId);
            } catch (e) {
                wait = RETRY_MS;
                this.warn(`Could not read the battery of ${deviceId}: ${(e as Error).message}`);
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
