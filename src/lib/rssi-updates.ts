/**
 * Limits how often the RSSI of each device is written. The time of the last update is kept in memory, so that the
 * state is read only once per device and not with every advertisement.
 */
export class RssiUpdates {
    /** When each RSSI state was last written */
    private readonly written = new Map<string, number>();

    /**
     * @param readState reads an RSSI state
     * @param intervalMs the shortest time between two updates
     */
    public constructor(
        private readonly readState: (id: string) => Promise<ioBroker.State | null | undefined | void>,
        private readonly intervalMs: number,
    ) {}

    /**
     * Writes the RSSI, unless that was done less than the interval ago
     *
     * @param id the full ID of the RSSI state
     * @param write writes the state
     */
    public async update(id: string, write: () => Promise<unknown>): Promise<void> {
        if (!this.written.has(id)) {
            const state = await this.readState(id);
            // Another advertisement may have been faster
            if (!this.written.has(id)) {
                this.observe(id, state || { val: null, ts: 0 });
            }
        }
        const now = Date.now();
        const last = this.written.get(id) ?? 0;
        // Unchanged values are written too, because some people use them for presence detection
        if (last + this.intervalMs >= now) {
            return;
        }
        this.written.set(id, now);
        try {
            await write();
        } catch (e) {
            this.written.delete(id);
            throw e;
        }
    }

    /**
     * An RSSI state was changed
     *
     * @param id the full ID of the state
     * @param state the new state
     */
    public observe(id: string, state: Pick<ioBroker.State, 'val' | 'ts'> | null | undefined): void {
        if (!state) {
            this.remove(id);
        } else {
            // 0 means that the device was gone: when it is back, that is written at once
            this.written.set(id, state.val ? state.ts : 0);
        }
    }

    /**
     * Forgets a deleted state
     *
     * @param id the full ID of the state
     */
    public remove(id: string): void {
        this.written.delete(id);
    }
}
