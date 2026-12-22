import { expect } from 'chai';
import type { PluginCommandContext } from '../plugin';
import { readFlowerPower } from './flower_power';

function float(value: number): Buffer {
    const data = Buffer.alloc(4);
    data.writeFloatLE(value);
    return data;
}

function context(values: Record<string, Buffer>): PluginCommandContext {
    return {
        connect: () =>
            Promise.resolve({
                subscribe: () => Promise.resolve(),
                write: () => Promise.resolve(),
                read: (uuid: string) => {
                    const value = values[uuid.slice(0, 8)];
                    return value ? Promise.resolve(value) : Promise.reject(new Error('not found'));
                },
                disconnect: () => Promise.resolve(),
            }),
    };
}

describe('Flower Power => ', () => {
    it('reads the values and leaves out missing and implausible ones', async () => {
        const values = {
            '39e1fa09': float(23.456),
            '39e1fa0a': float(-3),
            '39e1fa0b': float(-1),
            '2a19': Buffer.from([80]),
        };
        expect(await readFlowerPower(context(values), 'a0:14:3d:00:00:01')).to.deep.equal({
            moisture: 23.46,
            temperature: -3,
            battery: 80,
        });
    });

    it('fails when nothing can be read', async () => {
        const error = await readFlowerPower(context({}), 'a0:14:3d:00:00:01').catch((e: Error) => e);
        expect(error).to.be.instanceOf(Error);
    });
});
