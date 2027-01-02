import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';

/** The timers that were started by the context and have neither ended nor been cleared */
const pending = new Set<unknown>();

/**
 * The context of a command in the tests of the plugins
 *
 * @param connect opens the connection to the fake device
 */
export function testContext(connect: PluginCommandContext['connect']): PluginCommandContext {
    const setTimer = (callback: () => void, ms: number): ioBroker.Timeout => {
        const timer = setTimeout(() => {
            pending.delete(timer);
            callback();
        }, ms);
        pending.add(timer);
        return timer as unknown as ioBroker.Timeout;
    };
    return {
        connect,
        timers: {
            setTimeout: setTimer,
            clearTimeout: timer => {
                pending.delete(timer);
                clearTimeout(timer as unknown as NodeJS.Timeout);
            },
            delay: ms => new Promise(resolve => void setTimer(resolve, ms)),
        },
    };
}

/**
 * The context of a command for a fake device that can always be connected
 *
 * @param connection the connection to the fake device
 */
export function connectedContext(connection: PluginGattConnection): PluginCommandContext {
    return testContext(() => Promise.resolve(connection));
}

afterEach('the commands leave no timers behind', () => {
    const count = pending.size;
    pending.clear();
    expect(count).to.equal(0);
});
