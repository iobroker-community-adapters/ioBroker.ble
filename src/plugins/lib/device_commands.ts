/** Helpers for the plugin commands that control devices */

/**
 * The MAC address of a command in lower case with colons
 *
 * @param address the address of the message
 */
export function parseAddress(address: unknown): string {
    if (typeof address !== 'string' || !/^(?:[0-9a-f]{2}[:-]?){5}[0-9a-f]{2}$/i.test(address.trim())) {
        throw new Error('address must be a Bluetooth MAC address');
    }
    return address.trim().replace(/[:-]/g, '').toLowerCase().match(/../g)!.join(':');
}

/** The last command of each device */
const queues = new Map<string, Promise<unknown>>();

/**
 * Runs the task after the previous task of the same device has ended, whether it succeeded or not
 *
 * @param address the Bluetooth address of the device
 * @param task what to do with the device
 */
export function queueForDevice<T>(address: string, task: () => Promise<T>): Promise<T> {
    const key = address.toLowerCase();
    const previous = queues.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    queues.set(key, run);
    void run
        .finally(() => {
            if (queues.get(key) === run) {
                queues.delete(key);
            }
        })
        .catch(() => undefined);
    return run;
}
