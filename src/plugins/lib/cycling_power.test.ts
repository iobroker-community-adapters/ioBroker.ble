import { expect } from 'chai';
import { CyclingPower } from './cycling_power';

describe('cycling power => ', () => {
    const tick = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

    it('writes the watts and disconnects when no measurement arrives anymore', async () => {
        let time = 0;
        let idle: (() => void) | undefined;
        let notify: ((data: Buffer) => void) | undefined;
        let connects = 0;
        let disconnects = 0;
        const watts: number[] = [];
        const power = new CyclingPower(
            {
                connect: () => {
                    connects++;
                    return Promise.resolve({
                        subscribe: (_c: string, onData: (data: Buffer) => void) => {
                            notify = onData;
                            return Promise.resolve();
                        },
                        disconnect: () => {
                            disconnects++;
                            return Promise.resolve();
                        },
                        onDisconnect: () => {},
                    });
                },
                write: (_id, value) => watts.push(value),
                warn: () => {},
                setTimeout: callback => (idle = callback),
                clearTimeout: () => (idle = undefined),
            },
            () => time,
        );
        power.observe('a');
        expect(connects).to.equal(0);
        power.configure('a', true);
        power.observe('a');
        power.observe('a');
        await tick();
        notify!(Buffer.from('0000fa00', 'hex'));
        notify!(Buffer.from('00', 'hex'));
        idle!();
        await tick();
        expect(watts).to.deep.equal([250]);
        expect([connects, disconnects]).to.deep.equal([1, 1]);
        power.observe('a');
        expect(connects).to.equal(1);
        time = 15_000;
        power.observe('a');
        await tick();
        power.stop();
        await tick();
        expect([connects, disconnects]).to.deep.equal([2, 2]);
    });
});
