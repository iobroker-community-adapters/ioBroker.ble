import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { PluginCommandContext } from '../plugin';

const SERVICE = 'fee7';
const WRITE = '36f5';
const NOTIFY = '36f6';
/** Fixed key of the MagicSwitchBot app protocol, the same for all devices */
const PROTOCOL_KEY = Buffer.from('2a61395c405549513a5a4b621b6d3735', 'hex');
const ACTIONS = { off: 0, on: 1, push: 2 } as const;
/** How long the device may take to answer a request */
const ANSWER_TIMEOUT_MS = 4000;
/** The arm needs this long to move: the next command for the device waits for it */
const MOVE_TIME_MS = 2250;

export type MagicSwitchBotAction = keyof typeof ACTIONS;

/**
 * Encrypts or decrypts one 16-byte block
 *
 * @param block the block
 * @param decrypt whether to decrypt
 */
export function cryptBlock(block: Buffer, decrypt = false): Buffer {
    const cipher = decrypt
        ? createDecipheriv('aes-128-ecb', PROTOCOL_KEY, null)
        : createCipheriv('aes-128-ecb', PROTOCOL_KEY, null);
    cipher.setAutoPadding(false);
    return Buffer.concat([cipher.update(block), cipher.final()]);
}

export interface MagicSwitchBotTiming {
    answerTimeoutMs: number;
    moveTimeMs: number;
}

/** Commands for the same device run one after the other */
const queues = new Map<string, Promise<unknown>>();

/**
 * Connects to a MagicSwitchBot, authenticates with the PIN (if one is set on the device) and runs the action.
 * Resolves when the device has accepted the action and the arm has had time to move.
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the device
 * @param action on, off or push
 * @param pin the six-digit PIN, if the device has one
 * @param timing how long to wait, only changed by tests
 */
export function runMagicSwitchBotAction(
    context: PluginCommandContext,
    address: string,
    action: MagicSwitchBotAction,
    pin?: string,
    timing: MagicSwitchBotTiming = { answerTimeoutMs: ANSWER_TIMEOUT_MS, moveTimeMs: MOVE_TIME_MS },
): Promise<void> {
    const key = address.toLowerCase();
    const previous = queues.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => runAction(context, key, action, pin, timing));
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

async function runAction(
    context: PluginCommandContext,
    address: string,
    action: MagicSwitchBotAction,
    pin: string | undefined,
    timing: MagicSwitchBotTiming,
): Promise<void> {
    const connection = await context.connect(address);
    try {
        let onReply: ((data: Buffer) => void) | undefined;
        await connection.subscribe(
            NOTIFY,
            data => {
                if (data.length === 16) {
                    onReply?.(cryptBlock(data, true));
                }
            },
            SERVICE,
        );

        const request = async (command: number, parameters: Buffer, token?: Buffer): Promise<Buffer> => {
            // command, 1, length of the parameters, parameters, token, random padding
            const block = randomBytes(16);
            block.set([command, 1, parameters.length]);
            parameters.copy(block, 3);
            token?.copy(block, 3 + parameters.length);
            let timer: NodeJS.Timeout | undefined;
            const reply = new Promise<Buffer>((resolve, reject) => {
                onReply = data => {
                    if (data[0] === command) {
                        resolve(data);
                    }
                };
                timer = setTimeout(() => reject(new Error('MagicSwitchBot did not answer')), timing.answerTimeoutMs);
            });
            try {
                const [, answer] = await Promise.all([
                    connection.write(WRITE, cryptBlock(block), false, SERVICE),
                    reply,
                ]);
                return answer;
            } finally {
                onReply = undefined;
                clearTimeout(timer);
            }
        };

        // 0x06: authenticate, the answer carries the token for the next command
        const auth = await request(0x06, Buffer.from(pin ?? '', 'ascii'));
        if (auth[1] !== 0x02 || (auth[2] !== 4 && (auth[2] !== 9 || auth[10] !== 0x07))) {
            throw new Error('MagicSwitchBot did not accept the PIN or identify the device');
        }
        // 0x05: the action
        const result = await request(0x05, Buffer.from([ACTIONS[action]]), auth.subarray(3, 7));
        if (result[1] !== 0x02 || result[2] !== 1 || result[3] !== 0) {
            throw new Error('MagicSwitchBot rejected the action');
        }
        await new Promise(resolve => setTimeout(resolve, timing.moveTimeMs));
    } finally {
        await connection.disconnect().catch(() => undefined);
    }
}
