import type { PluginCommandContext } from '../plugin';
import { queueForDevice } from './device_commands';

const SERVICE = 'cba20d00-224d-11e6-9fb8-0002a5d5c51b';
const COMMAND = 'cba20002-224d-11e6-9fb8-0002a5d5c51b';
const RESPONSE = 'cba20003-224d-11e6-9fb8-0002a5d5c51b';
/** How long the Bot may take to answer a command */
const ANSWER_TIMEOUT_MS = 10000;

export const SWITCHBOT_ACTIONS = { press: 0x00, on: 0x01, off: 0x02, stop: 0x03 } as const;
export type SwitchBotAction = keyof typeof SWITCHBOT_ACTIONS;

/**
 * Sends an action to a SwitchBot Bot without password and waits for the answer of the device
 *
 * @param context connects to the device
 * @param address the Bluetooth address of the Bot
 * @param action press, on, off or stop
 * @param answerTimeoutMs how long to wait for the answer, only changed by tests
 */
export function runSwitchBotAction(
    context: PluginCommandContext,
    address: string,
    action: SwitchBotAction,
    answerTimeoutMs = ANSWER_TIMEOUT_MS,
): Promise<void> {
    return queueForDevice(address, async () => {
        const connection = await context.connect(address);
        let timer: ioBroker.Timeout | undefined;
        try {
            let commandSent = false;
            let onStatus: (status: number) => void;
            const answer = new Promise<number>(resolve => (onStatus = resolve));
            await connection.subscribe(
                RESPONSE,
                data => {
                    if (commandSent && data.length > 0) {
                        onStatus(data[0]);
                    }
                },
                SERVICE,
            );
            commandSent = true;
            await connection.write(COMMAND, Buffer.from([0x57, 0x01, SWITCHBOT_ACTIONS[action]]), false, SERVICE);
            const status = await Promise.race([
                answer,
                new Promise<never>((_resolve, reject) => {
                    timer = context.timers.setTimeout(
                        () => reject(new Error('SwitchBot did not answer')),
                        answerTimeoutMs,
                    );
                }),
            ]);
            if (status !== 1) {
                throw new Error(`SwitchBot rejected the action (status 0x${status.toString(16).padStart(2, '0')})`);
            }
        } finally {
            context.timers.clearTimeout(timer);
            await connection.disconnect().catch(() => undefined);
        }
    });
}
