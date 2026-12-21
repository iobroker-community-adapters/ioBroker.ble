import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { queueForDevice } from './device_commands';

const PIN = '47e9ee30-47e9-11e4-8939-164230d1df67';
const TEMPERATURES = '47e9ee2b-47e9-11e4-8939-164230d1df67';
const BATTERY = '47e9ee2c-47e9-11e4-8939-164230d1df67';
/** A value the thermostat keeps as it is (writing) or does not know (reading) */
const UNCHANGED = 0x80;
/** The setpoints in the order of the temperature block, after the current temperature */
export const COMET_BLUE_SETPOINTS = ['manualSetpoint', 'ecoSetpoint', 'comfortSetpoint'] as const;

export interface CometBlueStatus {
    temperature?: number;
    manualSetpoint?: number;
    ecoSetpoint?: number;
    comfortSetpoint?: number;
    battery?: number;
}

export type CometBlueSetpoints = Partial<Record<(typeof COMET_BLUE_SETPOINTS)[number], number>>;

/**
 * The PIN as the four bytes the thermostat expects
 *
 * @param pin the PIN in decimal digits, 0 if none was set
 */
export function encodePin(pin: unknown): Buffer {
    if (typeof pin !== 'string' || !/^\d{1,10}$/.test(pin) || Number(pin) > 0xffffffff) {
        throw new Error('pin must be the PIN of the thermostat as a string of digits');
    }
    const access = Buffer.alloc(4);
    access.writeUInt32LE(Number(pin));
    return access;
}

/**
 * Checks the setpoints of a command
 *
 * @param message the message of the command
 */
export function parseSetpoints(message: Record<string, unknown>): CometBlueSetpoints {
    const result: CometBlueSetpoints = {};
    for (const field of COMET_BLUE_SETPOINTS) {
        const value = message[field];
        if (value === undefined) {
            continue;
        }
        if (typeof value !== 'number' || value < 8 || value > 28 || !Number.isInteger(value * 2)) {
            throw new Error(`${field} must be a temperature from 8 to 28 °C in steps of 0.5`);
        }
        result[field] = value;
    }
    if (!Object.keys(result).length) {
        throw new Error(`At least one of ${COMET_BLUE_SETPOINTS.join(', ')} is required`);
    }
    return result;
}

/** Connects, unlocks the thermostat with the PIN, runs the task and disconnects */
function withThermostat<T>(
    context: PluginCommandContext,
    address: string,
    access: Buffer,
    task: (connection: PluginGattConnection) => Promise<T>,
): Promise<T> {
    return queueForDevice(address, async () => {
        const connection = await context.connect(address);
        try {
            await connection.write(PIN, access);
            return await task(connection);
        } finally {
            await connection.disconnect().catch(() => undefined);
        }
    });
}

/**
 * The temperature block: current temperature, manual, eco and comfort setpoint, offset, two window values
 *
 * @param connection the connection to the unlocked thermostat
 */
async function readTemperatures(connection: PluginGattConnection): Promise<Buffer> {
    const data = await connection.read(TEMPERATURES);
    if (data.length !== 7) {
        throw new Error('Invalid temperature data from the thermostat');
    }
    return data;
}

/**
 * Reads temperature, setpoints and battery of a Comet Blue thermostat
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the thermostat
 * @param pin the PIN of the thermostat
 */
export function readCometBlue(context: PluginCommandContext, address: string, pin: unknown): Promise<CometBlueStatus> {
    const access = encodePin(pin);
    return withThermostat(context, address, access, async connection => {
        const data = await readTemperatures(connection);
        const status: CometBlueStatus = {};
        for (const [offset, field] of (['temperature', ...COMET_BLUE_SETPOINTS] as const).entries()) {
            const value = data.readInt8(offset);
            if (value !== -128) {
                status[field] = value / 2;
            }
        }
        // not every firmware has the battery characteristic
        const battery = await connection.read(BATTERY).catch(() => undefined);
        if (battery?.length === 1 && battery[0] <= 100) {
            status.battery = battery[0];
        }
        return status;
    });
}

/**
 * Writes one or more setpoints of a Comet Blue thermostat
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the thermostat
 * @param pin the PIN of the thermostat
 * @param setpoints the setpoints to change
 */
export function setCometBlueSetpoints(
    context: PluginCommandContext,
    address: string,
    pin: unknown,
    setpoints: CometBlueSetpoints,
): Promise<void> {
    const access = encodePin(pin);
    return withThermostat(context, address, access, async connection => {
        const current = await readTemperatures(connection);
        if (current[4] === UNCHANGED) {
            throw new Error('Could not read the temperature offset of the thermostat');
        }
        const block = Buffer.alloc(7, UNCHANGED);
        for (const [index, field] of COMET_BLUE_SETPOINTS.entries()) {
            const value = setpoints[field];
            if (value !== undefined) {
                block[index + 1] = value * 2;
            }
        }
        // the thermostat expects its offset, even if it does not change
        block[4] = current[4];
        await connection.write(TEMPERATURES, block);
    });
}
