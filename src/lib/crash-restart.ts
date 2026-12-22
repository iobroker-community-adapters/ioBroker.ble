/** Decides how the local scanner is started again after a crash of the native Bluetooth library */

const CRASH_SIGNALS = ['SIGABRT', 'SIGBUS', 'SIGILL', 'SIGSEGV', 'SIGTRAP'];
const FIRST_DELAY_MS = 1000;
const MAX_DELAY_MS = 60_000;
/** A scanner that ran this long counts as working */
const STABLE_MS = 60_000;

/**
 * Whether a process was ended by a crash, not on purpose
 *
 * @param signal the signal that ended the process
 */
export function isCrashSignal(signal: string | null): boolean {
    return !!signal && CRASH_SIGNALS.includes(signal);
}

export class CrashBackoff {
    private delay = FIRST_DELAY_MS;

    /**
     * The time to wait before the next start, doubled while the crashes follow each other
     *
     * @param uptimeMs how long the crashed process ran
     */
    public next(uptimeMs: number): number {
        if (uptimeMs >= STABLE_MS) {
            this.delay = FIRST_DELAY_MS;
        }
        const delay = this.delay;
        this.delay = Math.min(delay * 2, MAX_DELAY_MS);
        return delay;
    }
}
