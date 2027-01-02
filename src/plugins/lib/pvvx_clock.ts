import type { AdapterTimers } from '../../lib/timers';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { queueForDevice } from './device_commands';

/**
 * The clock of thermometers with the custom firmware pvvx/ATC_MiThermometer. A command is written to the
 * characteristic, the answer is the notification that starts with the same byte.
 */
const SERVICE = '00001f10-0000-1000-8000-00805f9b34fb';
const COMMAND = '00001f1f-0000-1000-8000-00805f9b34fb';
/** Alone it reads the configuration. More bytes would overwrite it! */
const CMD_CONFIG = 0x55;
/** Alone it reads the clock, with 4 more bytes it sets it */
const CMD_TIME = 0x23;

const ANSWER_TIMEOUT_MS = 10_000;
/** How far the clock may be off after it was set, in seconds */
const MAX_DEVIATION_S = 2;

/** Default names of the models with a display, followed by the end of the MAC address */
const DEFAULT_NAME = /^(?:ATC|CGD|CGG|MHO)_([0-9A-F]{6})$/i;

/**
 * Whether the device has the default name of the pvvx firmware. Its BTHome packets look like those of any other device.
 *
 * @param name the advertised name
 * @param address the Bluetooth address
 */
export function hasPvvxName(name: string | undefined, address: string): boolean {
    const suffix = DEFAULT_NAME.exec(name ?? '')?.[1].toLowerCase();
    return suffix !== undefined && address.replace(/[:-]/g, '').toLowerCase().endsWith(suffix);
}

/**
 * The command that sets the clock. The device knows no time zones, so it gets the local time as if it were UTC.
 *
 * @param date the time to set
 * @param offsetMinutes minutes east of UTC
 */
export function encodePvvxClock(date: Date, offsetMinutes: number): Buffer {
    const command = Buffer.alloc(5);
    command[0] = CMD_TIME;
    command.writeUInt32LE(Math.floor(date.getTime() / 1000) + offsetMinutes * 60, 1);
    return command;
}

/**
 * Sets the clock of a thermometer with pvvx firmware to the local time of this host
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the thermometer
 * @param timeoutMs how long to wait for each answer
 * @returns the time that was set, in milliseconds
 */
export function syncPvvxClock(
    context: PluginCommandContext,
    address: string,
    timeoutMs = ANSWER_TIMEOUT_MS,
): Promise<number> {
    return queueForDevice(address, async () => {
        const connection = await context.connect(address);
        try {
            const request = await openCommands(connection, context.timers, timeoutMs);
            // Other firmware can use the same advertisement format
            if ((await request(Buffer.from([CMD_CONFIG]))).length < 10) {
                throw new Error('the device does not answer like the pvvx firmware');
            }
            // the time is taken after the connection is up, it can take some seconds
            const now = new Date();
            const command = encodePvvxClock(now, -now.getTimezoneOffset());
            const answer = await request(command);
            if (answer.length < 5 || Math.abs(answer.readUInt32LE(1) - command.readUInt32LE(1)) > MAX_DEVIATION_S) {
                throw new Error('the device did not take the time');
            }
            return Math.floor(now.getTime() / 1000) * 1000;
        } finally {
            await connection.disconnect().catch(() => undefined);
        }
    });
}

/**
 * Switches on the notifications of the command characteristic
 *
 * @param connection the connection to the device
 * @param timers the timers of the adapter
 * @param timeoutMs how long to wait for each answer
 * @returns sends a command and resolves with its answer, one at a time
 */
async function openCommands(
    connection: PluginGattConnection,
    timers: AdapterTimers,
    timeoutMs: number,
): Promise<(command: Buffer) => Promise<Buffer>> {
    let onAnswer: ((data: Buffer) => void) | undefined;
    await connection.subscribe(COMMAND, data => onAnswer?.(data), SERVICE);
    return command =>
        new Promise<Buffer>((resolve, reject) => {
            const timer = timers.setTimeout(
                () => reject(new Error(`no answer to the command 0x${command[0].toString(16)}`)),
                timeoutMs,
            );
            // The device also sends its measurements in between
            onAnswer = data => {
                if (data[0] === command[0]) {
                    timers.clearTimeout(timer);
                    resolve(data);
                }
            };
            // The firmware only declares "write without response"
            connection.write(COMMAND, command, true, SERVICE).catch((e: Error) => {
                timers.clearTimeout(timer);
                reject(e);
            });
        });
}
