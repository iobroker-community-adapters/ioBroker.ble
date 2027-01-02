import { expect } from 'chai';
import type { PluginGattConnection } from '../plugin';
import { connectedContext } from './command_context.test';
import { encodePvvxClock, hasPvvxName, syncPvvxClock } from './pvvx_clock';

const ADDRESS = 'a4:c1:38:12:34:56';

/** A thermometer that answers the commands with notifications, after a measurement (0x33) */
function fakeDevice(answers: (command: Buffer) => Buffer | undefined): {
    log: string[];
    sync: () => Promise<number>;
} {
    const log: string[] = [];
    let notify: (data: Buffer) => void = () => {};
    const connection = {
        subscribe: (characteristic: string, onData: (data: Buffer) => void, service: string) => {
            log.push(`subscribe ${service.slice(4, 8)}/${characteristic.slice(4, 8)}`);
            notify = onData;
            return Promise.resolve();
        },
        write: (_characteristic: string, data: Buffer, withoutResponse: boolean) => {
            log.push(
                `${withoutResponse ? 'command' : 'request'} ${data.subarray(0, 1).toString('hex')} ${data.length}`,
            );
            notify(Buffer.from('330102', 'hex'));
            const answer = answers(data);
            if (answer) {
                notify(answer);
            }
            return Promise.resolve();
        },
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    } as unknown as PluginGattConnection;
    return { log, sync: () => syncPvvxClock(connectedContext(connection), ADDRESS, 20) };
}

const config = Buffer.from('5559000000000a048b003700', 'hex');

async function errorOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (e) {
        return (e as Error).message;
    }
    throw new Error('the promise did not reject');
}

describe('pvvx clock => ', () => {
    it('encodes the local time in winter and summer', () => {
        expect(encodePvvxClock(new Date('2026-01-15T12:00:00Z'), 60).toString('hex')).to.equal('23d0e46869');
        expect(encodePvvxClock(new Date('2026-07-01T10:00:00Z'), 120).toString('hex')).to.equal('234001456a');
    });

    it('recognizes the default name with the end of the MAC address', () => {
        expect(hasPvvxName('ATC_123456', ADDRESS)).to.be.true;
        expect(hasPvvxName('ATC_123457', ADDRESS)).to.be.false;
        expect(hasPvvxName('Kitchen', ADDRESS)).to.be.false;
        expect(hasPvvxName(undefined, ADDRESS)).to.be.false;
    });

    it('checks the firmware, sets the clock and disconnects', async () => {
        const device = fakeDevice(command => (command[0] === 0x55 ? config : command));
        const before = Math.floor(Date.now() / 1000) * 1000;
        expect(await device.sync()).to.be.within(before, Date.now());
        expect(device.log).to.deep.equal(['subscribe 1f10/1f1f', 'command 55 1', 'command 23 5', 'disconnect']);
    });

    it('does not set the clock of another firmware', async () => {
        // the answer to an unknown command
        const device = fakeDevice(command => Buffer.from([command[0], 0xff]));
        expect(await errorOf(device.sync())).to.match(/pvvx firmware/);
        expect(device.log).to.deep.equal(['subscribe 1f10/1f1f', 'command 55 1', 'disconnect']);
    });

    it('fails when the device does not answer or keeps its time', async () => {
        const silent = fakeDevice(() => undefined);
        expect(await errorOf(silent.sync())).to.match(/no answer to the command 0x55/);
        expect(silent.log.at(-1)).to.equal('disconnect');

        const stubborn = fakeDevice(command => (command[0] === 0x55 ? config : Buffer.from('2300000000', 'hex')));
        expect(await errorOf(stubborn.sync())).to.match(/did not take the time/);
    });
});
