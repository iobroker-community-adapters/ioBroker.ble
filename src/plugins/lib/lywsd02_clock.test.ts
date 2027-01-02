import { expect } from 'chai';
import { PermanentError } from '../../lib/device-polling';
import type { PluginGattConnection } from '../plugin';
import { connectedContext, testContext } from './command_context.test';
import { encodeClock, syncLywsd02Clock } from './lywsd02_clock';

describe('LYWSD02 clock => ', () => {
    it('encodes the Unix time and the UTC offset', () => {
        const date = new Date('2026-01-02T03:04:05.678Z');
        const time = Buffer.alloc(4);
        time.writeUInt32LE(1767323045);
        expect(encodeClock(date, 60).toString('hex')).to.equal(`${time.toString('hex')}01`);
        expect(encodeClock(date, -300).toString('hex')).to.equal(`${time.toString('hex')}fb`);
    });

    it('rejects time zones with half hours', () => {
        expect(() => encodeClock(new Date(), 330)).to.throw(/whole number of hours/);
    });

    it('does not connect in a time zone with half hours', async () => {
        const original = Date.prototype.getTimezoneOffset;
        Date.prototype.getTimezoneOffset = () => -330;
        let connects = 0;
        let error: unknown;
        try {
            await syncLywsd02Clock(
                testContext(() => {
                    connects++;
                    return Promise.reject(new Error('connected'));
                }),
                'aa:bb:cc:dd:ee:ff',
            );
        } catch (e) {
            error = e;
        } finally {
            Date.prototype.getTimezoneOffset = original;
        }
        expect(error).to.be.instanceOf(PermanentError);
        expect(connects).to.equal(0);
    });

    it('writes the current time and disconnects', async () => {
        const log: string[] = [];
        const connection = {
            write: (characteristic: string, data: Buffer) => {
                log.push(`write ${characteristic.slice(0, 8)} ${data.length}`);
                return Promise.resolve();
            },
            disconnect: () => {
                log.push('disconnect');
                return Promise.resolve();
            },
        } as unknown as PluginGattConnection;
        const before = Math.floor(Date.now() / 1000) * 1000;
        const time = await syncLywsd02Clock(connectedContext(connection), 'aa:bb:cc:dd:ee:ff');
        expect(time).to.be.within(before, Date.now());
        // the clock of this host may be in a time zone with half hours
        if (new Date().getTimezoneOffset() % 60 === 0) {
            expect(log).to.deep.equal(['write ebe0ccb7 5', 'disconnect']);
        }
    });
});
