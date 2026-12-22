/** Remembers the RSSI states, so that they are not read from the database for every advertisement */

export interface CachedRssi {
    val: unknown;
    ts: number;
}

export class RssiCache {
    private readonly states = new Map<string, CachedRssi>();

    public constructor(private readonly read: (id: string) => Promise<CachedRssi | null | undefined>) {}

    /**
     * The state, from the database only if it is not known yet
     *
     * @param id the full ID of the state
     */
    public async get(id: string): Promise<CachedRssi | undefined> {
        let state = this.states.get(id);
        if (!state) {
            const stored = await this.read(id);
            // a change may have arrived while the database answered, it is newer
            state = this.states.get(id);
            if (!state && stored) {
                state = { val: stored.val, ts: stored.ts };
                this.states.set(id, state);
            }
        }
        return state;
    }

    /**
     * Takes over a written or changed state
     *
     * @param id the full ID of the state
     * @param state the new value, nothing if it was deleted
     */
    public set(id: string, state: CachedRssi | null | undefined): void {
        if (state) {
            this.states.set(id, { val: state.val, ts: state.ts });
        } else {
            this.states.delete(id);
        }
    }
}
