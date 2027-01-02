import type { PluginCommandContext } from '../plugin';
import { queueForDevice } from './device_commands';

/**
 * Protocol of the SkyRC MC3000 charger, see https://skyrc-ble.readthedocs.io/en/latest/protocol.html
 * Requests and answers are frames of 20 bytes: 0x0f, command, parameter, data, checksum
 */
const SERVICE = 'ffe0';
const SLOT_DATA = 'ffe1';
const HEADER = 0x0f;
const QUERY = 0x55;
const START = 0x05;
const STOP = 0xfe;
const FRAME_LENGTH = 20;
/** How long the charger may take to answer a request */
const ANSWER_TIMEOUT_MS = 4000;
/** How often and at which interval the status is read after a start, until the slot runs */
const START_CHECKS = 5;
const START_CHECK_MS = 1000;
const STATUS_DONE = 4;
/** Status codes from here on are errors, e.g. the capacity or time limit */
const STATUS_ERROR = 128;

export interface Mc3000Slot {
    slot: number;
    /** Status code of the charger */
    status: number;
    elapsedSeconds: number;
    /** V */
    voltage: number;
    /** A */
    current: number;
    /** mAh */
    capacity: number;
    /** °C according to the protocol description */
    temperature: number;
}

type Exchange = (command: number, parameter: number) => Promise<Buffer>;

/**
 * The slot of a command
 *
 * @param slot the slot of the message
 */
export function parseSlot(slot: unknown): number {
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > 4) {
        throw new Error('slot must be a number from 1 to 4');
    }
    return slot;
}

function checksum(frame: Buffer): number {
    return frame.subarray(0, FRAME_LENGTH - 1).reduce((sum, byte) => sum + byte, 0) & 0xff;
}

/**
 * Reads the status of a charging slot
 *
 * @param context connects to the charger
 * @param address the Bluetooth address of the charger
 * @param slot the slot, 1 to 4
 * @param timeoutMs how long to wait for an answer, only changed by tests
 */
export function readMc3000Slot(
    context: PluginCommandContext,
    address: string,
    slot: number,
    timeoutMs = ANSWER_TIMEOUT_MS,
): Promise<Mc3000Slot> {
    return withCharger(context, address, timeoutMs, async exchange => {
        const data = await exchange(QUERY, slot - 1);
        return {
            slot,
            status: data[6],
            elapsedSeconds: data.readUInt16BE(7),
            voltage: data.readUInt16BE(9) / 1000,
            current: data.readUInt16BE(11) / 1000,
            capacity: data.readUInt16BE(13),
            temperature: data[15],
        };
    });
}

/**
 * Starts or stops the program that is selected on the charger for a slot. Resolves when the charger has confirmed it,
 * and after a start when the slot runs.
 *
 * @param context connects to the charger
 * @param address the Bluetooth address of the charger
 * @param slot the slot, 1 to 4
 * @param action start or stop
 * @param timeoutMs how long to wait for an answer, only changed by tests
 * @param startCheckMs how long to wait before the status is read after a start, only changed by tests
 */
export function controlMc3000Slot(
    context: PluginCommandContext,
    address: string,
    slot: number,
    action: 'start' | 'stop',
    timeoutMs = ANSWER_TIMEOUT_MS,
    startCheckMs = START_CHECK_MS,
): Promise<void> {
    return withCharger(context, address, timeoutMs, async exchange => {
        // Many other devices use the same service: only a charger answers the query
        let status = (await exchange(QUERY, slot - 1))[6];
        if (action === 'stop') {
            await exchange(STOP, 1 << (slot - 1));
            return;
        }
        // The charger ignores a start until such a slot was cleared with a stop
        if (status === STATUS_DONE) {
            throw new Error(`slot ${slot} is finished, send stop first`);
        }
        if (status >= STATUS_ERROR) {
            throw new Error(`slot ${slot} shows the error ${status}, send stop first`);
        }
        await exchange(START, 1 << (slot - 1));
        // The charger may confirm a start that it does not carry out
        for (let i = 0; i < START_CHECKS; i++) {
            await new Promise(resolve => setTimeout(resolve, startCheckMs));
            status = (await exchange(QUERY, slot - 1))[6];
            if (status >= STATUS_ERROR) {
                throw new Error(`slot ${slot} shows the error ${status} after the start`);
            }
            if (status !== 0) {
                return;
            }
        }
        throw new Error(`the charger confirmed the start, but slot ${slot} does not run`);
    });
}

function withCharger<T>(
    context: PluginCommandContext,
    address: string,
    timeoutMs: number,
    job: (exchange: Exchange) => Promise<T>,
): Promise<T> {
    return queueForDevice(address, async () => {
        const connection = await context.connect(address);
        try {
            const withResponse = connection.characteristics
                ?.find(({ uuid }) => uuid === SLOT_DATA)
                ?.properties.includes('write');
            let onData: ((data: Buffer) => void) | undefined;
            await connection.subscribe(SLOT_DATA, data => onData?.(data), SERVICE);

            return await job((command, parameter) => {
                const request = Buffer.alloc(FRAME_LENGTH);
                request.set([HEADER, command, parameter]);
                request[FRAME_LENGTH - 1] = checksum(request);
                return new Promise<Buffer>((resolve, reject) => {
                    const timer = context.timers.setTimeout(
                        () => reject(new Error('the MC3000 did not answer')),
                        timeoutMs,
                    );
                    onData = data => {
                        if (
                            data.length === FRAME_LENGTH &&
                            data.subarray(0, 3).equals(request.subarray(0, 3)) &&
                            data[FRAME_LENGTH - 1] === checksum(data)
                        ) {
                            context.timers.clearTimeout(timer);
                            resolve(data);
                        }
                    };
                    connection.write(SLOT_DATA, request, !withResponse, SERVICE).catch((e: Error) => {
                        context.timers.clearTimeout(timer);
                        reject(e);
                    });
                });
            });
        } finally {
            await connection.disconnect().catch(() => undefined);
        }
    });
}
