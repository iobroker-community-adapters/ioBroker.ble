import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { connectedContext } from './command_context.test';
import { runSwitchBotAction } from './switchbot_bot';

/**
 * A SwitchBot Bot that answers each command with the status, or not at all
 *
 * @param status the first byte of the answer
 */
function fakeBot(status?: number): { context: PluginCommandContext; log: string[] } {
    const log: string[] = [];
    let notify: ((data: Buffer) => void) | undefined;
    const connection: PluginGattConnection = {
        subscribe: (characteristic, onData) => {
            notify = onData;
            return Promise.resolve();
        },
        write: (characteristic, data, withoutResponse) => {
            log.push(`write ${characteristic.slice(0, 8)} ${data.toString('hex')} ${String(withoutResponse)}`);
            if (status !== undefined) {
                setImmediate(() => notify?.(Buffer.from([status])));
            }
            return Promise.resolve();
        },
        read: () => Promise.reject(new Error('not used')),
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    };
    return { log, context: connectedContext(connection) };
}

describe('SwitchBot Bot actions => ', () => {
    it('writes the command of each action and disconnects', async () => {
        for (const [action, hex] of [
            ['press', '570100'],
            ['on', '570101'],
            ['off', '570102'],
            ['stop', '570103'],
        ] as const) {
            const bot = fakeBot(0x01);
            await runSwitchBotAction(bot.context, 'aa:bb:cc:dd:ee:ff', action);
            expect(bot.log).to.deep.equal([`write cba20002 ${hex} false`, 'disconnect']);
        }
    });

    it('fails when the Bot rejects the action or does not answer, and disconnects', async () => {
        for (const [bot, message] of [
            [fakeBot(0x03), /status 0x03/],
            [fakeBot(), /did not answer/],
        ] as const) {
            let error: Error | undefined;
            try {
                await runSwitchBotAction(bot.context, 'aa:bb:cc:dd:ee:ff', 'press', 50);
            } catch (e) {
                error = e as Error;
            }
            expect(error?.message).to.match(message);
            expect(bot.log.at(-1)).to.equal('disconnect');
        }
    });
});
