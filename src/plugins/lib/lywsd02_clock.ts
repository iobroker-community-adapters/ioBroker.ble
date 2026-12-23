import { PermanentError } from '../../lib/device-polling';
import type { PluginCommandContext } from '../plugin';
import { queueForDevice } from './device_commands';

const CLOCK = 'ebe0ccb7-7a0a-4b0c-8a1a-6ff2997da3a6';

/**
 * The value of the clock of the factory firmware: Unix time in seconds and the UTC offset in whole hours
 *
 * @param date the time to set
 * @param offsetMinutes minutes east of UTC
 */
export function encodeClock(date: Date, offsetMinutes: number): Buffer {
    const offsetHours = offsetMinutes / 60;
    if (!Number.isInteger(offsetHours)) {
        throw new PermanentError('The LYWSD02 only supports time zones with a whole number of hours');
    }
    const value = Buffer.alloc(5);
    value.writeUInt32LE(Math.floor(date.getTime() / 1000));
    value.writeInt8(offsetHours, 4);
    return value;
}

/**
 * Sets the clock of an LYWSD02 with factory firmware to the time of this host
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the clock
 * @returns the time that was set, in milliseconds
 */
export function syncLywsd02Clock(context: PluginCommandContext, address: string): Promise<number> {
    return queueForDevice(address, async () => {
        // fails for an unsupported time zone, before connecting for nothing
        encodeClock(new Date(), -new Date().getTimezoneOffset());
        const connection = await context.connect(address);
        try {
            // the time is taken after the connection is up, it can take some seconds
            const now = new Date();
            await connection.write(CLOCK, encodeClock(now, -now.getTimezoneOffset()));
            return Math.floor(now.getTime() / 1000) * 1000;
        } finally {
            await connection.disconnect().catch(() => undefined);
        }
    });
}
