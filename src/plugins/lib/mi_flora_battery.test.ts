import { expect } from 'chai';
import type { PluginCommandContext } from '../plugin';
import { readMiFloraBattery } from './mi_flora_battery';

function context(value: string): { context: PluginCommandContext; closed: () => boolean } {
    let closed = false;
    return {
        closed: () => closed,
        context: {
            connect: () =>
                Promise.resolve({
                    subscribe: () => Promise.resolve(),
                    write: () => Promise.resolve(),
                    read: () => Promise.resolve(Buffer.from(value, 'hex')),
                    disconnect: () => {
                        closed = true;
                        return Promise.resolve();
                    },
                }),
        },
    };
}

describe('Mi Flora battery => ', () => {
    it('reads the first byte and disconnects', async () => {
        const { context: c, closed } = context('4a2b332e322e31');
        expect(await readMiFloraBattery(c, 'c4:7c:8d:00:00:01')).to.equal(74);
        expect(closed()).to.be.true;
    });

    it('rejects invalid values and disconnects', async () => {
        for (const value of ['', 'ff']) {
            const { context: c, closed } = context(value);
            const error = await readMiFloraBattery(c, 'c4:7c:8d:00:00:01').catch((e: Error) => e);
            expect(error).to.be.instanceOf(Error);
            expect(closed()).to.be.true;
        }
    });
});
