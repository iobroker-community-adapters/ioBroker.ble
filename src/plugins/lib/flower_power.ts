import type { PluginCommandContext } from '../plugin';

/** The calibrated live values are 32-bit floats, the battery level of the standard service is one byte */
export const FLOWER_POWER_VALUES = [
    { id: 'moisture', name: 'Soil moisture', role: 'value.humidity', unit: '%', max: 100, size: 4 },
    { id: 'temperature', name: 'Air temperature', role: 'value.temperature', unit: '°C', max: 85, size: 4 },
    { id: 'sunlight', name: 'Daily light integral', role: 'value', unit: 'mol/m²/d', max: Infinity, size: 4 },
    { id: 'battery', name: 'Battery', role: 'value.battery', unit: '%', max: 100, size: 1 },
] as const;

const CHARACTERISTICS = {
    moisture: '39e1fa09-84a8-11e2-afba-0002a5d5c51b',
    temperature: '39e1fa0a-84a8-11e2-afba-0002a5d5c51b',
    sunlight: '39e1fa0b-84a8-11e2-afba-0002a5d5c51b',
    battery: '2a19',
};

export type FlowerPowerId = (typeof FLOWER_POWER_VALUES)[number]['id'];

/**
 * Reads the values of a Flower Power. A value that cannot be read is left out, e.g. with an old firmware.
 *
 * @param context opens the GATT connection
 * @param address the Bluetooth address of the sensor
 * @returns the plausible values, at least one
 */
export async function readFlowerPower(
    context: PluginCommandContext,
    address: string,
): Promise<Partial<Record<FlowerPowerId, number>>> {
    const connection = await context.connect(address);
    const result: Partial<Record<FlowerPowerId, number>> = {};
    let failure: unknown;
    try {
        for (const { id, size, max } of FLOWER_POWER_VALUES) {
            try {
                const data = await connection.read(CHARACTERISTICS[id]);
                if (data.length !== size) {
                    continue;
                }
                const value = size === 1 ? data[0] : data.readFloatLE();
                // temperatures may be negative, the others not
                if (Number.isFinite(value) && value >= (id === 'temperature' ? -40 : 0) && value <= max) {
                    result[id] = Math.round(value * 100) / 100;
                }
            } catch (e) {
                failure = e;
            }
        }
    } finally {
        await connection.disconnect().catch(() => undefined);
    }
    if (!Object.keys(result).length) {
        throw new Error(`no readable values${failure ? `: ${(failure as Error).message}` : ''}`);
    }
    return result;
}
