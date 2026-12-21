/** Resets the signal strength of devices from which nothing has been received for a while */

/** What the expiry needs from the adapter */
export interface RssiExpiryHost {
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(timer: any): void;
    /** Sets the RSSI state to 0 */
    reset(id: string): Promise<unknown>;
    warn(message: string): void;
}

interface Device {
    lastSeen: number;
    timer?: unknown;
}

export class RssiExpiry {
    private readonly devices = new Map<string, Device>();

    public constructor(
        private readonly host: RssiExpiryHost,
        private readonly timeoutMs: number,
        private readonly now: () => number = Date.now,
    ) {}

    /**
     * Something was received from the device of this RSSI state
     *
     * @param id the ID of the RSSI state
     * @param time when, only needed for values from before the start of the adapter
     */
    public seen(id: string, time = this.now()): void {
        let device = this.devices.get(id);
        if (!device) {
            device = { lastSeen: time };
            this.devices.set(id, device);
        }
        device.lastSeen = time;
        // one timer per device, not restarted with every advertisement
        if (device.timer === undefined) {
            this.schedule(id, device);
        }
    }

    /**
     * Forgets a deleted state
     *
     * @param id the ID of the RSSI state
     */
    public remove(id: string): void {
        const timer = this.devices.get(id)?.timer;
        if (timer !== undefined) {
            this.host.clearTimeout(timer);
        }
        this.devices.delete(id);
    }

    /** Cancels all timers */
    public stop(): void {
        for (const id of [...this.devices.keys()]) {
            this.remove(id);
        }
    }

    private schedule(id: string, device: Device): void {
        const delay = Math.max(0, device.lastSeen + this.timeoutMs - this.now());
        device.timer = this.host.setTimeout(() => this.check(id, device), delay);
    }

    private check(id: string, device: Device): void {
        device.timer = undefined;
        if (device.lastSeen + this.timeoutMs > this.now()) {
            this.schedule(id, device);
            return;
        }
        this.devices.delete(id);
        this.host.reset(id).catch((e: unknown) => this.host.warn(`Could not reset ${id}: ${String(e)}`));
    }
}
