import type { PluginCommandContext } from '../plugin';

/** The characteristic with battery level and firmware version of the Mi Flora plant sensor */
const CHARACTERISTIC = '00001a02-0000-1000-8000-00805f9b34fb';

/**
 * Reads the battery level of a Mi Flora, which it does not advertise
 *
 * @param context opens the GATT connection
 * @param address the Bluetooth address of the sensor
 * @returns the battery level in percent
 */
export async function readMiFloraBattery(context: PluginCommandContext, address: string): Promise<number> {
    const connection = await context.connect(address);
    try {
        const data = await connection.read(CHARACTERISTIC);
        if (!data.length || data[0] > 100) {
            throw new Error(`invalid battery value "${data.toString('hex')}"`);
        }
        return data[0];
    } finally {
        await connection.disconnect().catch(() => undefined);
    }
}
