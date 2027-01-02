import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { connectedContext, testContext } from './command_context.test';
import { parseSetpoints, readCometBlue, setCometBlueSetpoints } from './comet_blue_actions';

/**
 * A thermostat with the given temperature block
 *
 * @param block the temperature block as hex
 * @param battery the battery level, missing if the firmware has no such characteristic
 */
function fakeThermostat(block: string, battery?: number): { context: PluginCommandContext; log: string[] } {
    const log: string[] = [];
    const connection: PluginGattConnection = {
        subscribe: () => Promise.reject(new Error('not used')),
        write: (characteristic, data) => {
            log.push(`write ${characteristic.slice(0, 8)} ${data.toString('hex')}`);
            return Promise.resolve();
        },
        read: characteristic => {
            if (characteristic.startsWith('47e9ee2b')) {
                return Promise.resolve(Buffer.from(block, 'hex'));
            }
            return battery === undefined
                ? Promise.reject(new Error('not found'))
                : Promise.resolve(Buffer.from([battery]));
        },
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    };
    return { log, context: connectedContext(connection) };
}

describe('Comet Blue actions => ', () => {
    const address = 'aa:bb:cc:dd:ee:ff';

    it('sends the PIN and reads temperature, setpoints and battery', async () => {
        const device = fakeThermostat('2b242228800000', 77);
        expect(await readCometBlue(device.context, address, '1234')).to.deep.equal({
            temperature: 21.5,
            manualSetpoint: 18,
            ecoSetpoint: 17,
            comfortSetpoint: 20,
            battery: 77,
        });
        expect(device.log).to.deep.equal(['write 47e9ee30 d2040000', 'disconnect']);
    });

    it('leaves out unknown values and a missing battery', async () => {
        const device = fakeThermostat('80802280000000');
        expect(await readCometBlue(device.context, address, '0')).to.deep.equal({ ecoSetpoint: 17 });
    });

    it('writes only the requested setpoints and keeps the offset', async () => {
        const device = fakeThermostat('2b242228fe0000');
        await setCometBlueSetpoints(device.context, address, '0', { comfortSetpoint: 21.5 });
        expect(device.log).to.deep.equal(['write 47e9ee30 00000000', 'write 47e9ee2b 8080802bfe8080', 'disconnect']);
    });

    it('fails on invalid data and disconnects', async () => {
        const device = fakeThermostat('2b24');
        let error: Error | undefined;
        try {
            await readCometBlue(device.context, address, '0');
        } catch (e) {
            error = e as Error;
        }
        expect(error?.message).to.match(/temperature data/);
        expect(device.log.at(-1)).to.equal('disconnect');
    });

    it('rejects invalid PINs and setpoints before connecting', () => {
        const context = testContext(() => Promise.reject(new Error('must not connect')));
        expect(() => readCometBlue(context, address, 1234)).to.throw(/pin/);
        expect(() => parseSetpoints({ manualSetpoint: 7.5 })).to.throw(/manualSetpoint/);
        expect(() => parseSetpoints({ ecoSetpoint: 20.2 })).to.throw(/ecoSetpoint/);
        expect(() => parseSetpoints({})).to.throw(/At least one/);
    });
});
