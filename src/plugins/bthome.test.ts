import { expect } from 'chai';
import { Global as _ } from '../lib/global';
import plugin from './bthome';

function contextOf(hex: string): any {
    return plugin.createContext({
        address: 'a4:c1:38:12:34:56',
        advertisement: { serviceData: [{ uuid: 'fcd2', data: Buffer.from(hex, 'hex') }] },
    } as any);
}

describe('bthome plugin => ', () => {
    before(() => {
        _['_adapter'] = { log: { debug: () => {} } } as any;
    });

    describe('the states of the objects and of the values are the same => ', () => {
        it('for labels with spaces and brackets', () => {
            const context = contextOf(
                '40' +
                    '1601' + // battery charging
                    '40e803' + // distance (mm) 1000
                    '461e' + // UV index 3
                    '6402', // light level: bright
            );
            const objects = plugin.defineObjects(context)!;
            const values = plugin.getValues(context)!;

            const ids = objects.states.map(s => s.id);
            expect(ids).to.deep.equal(['distance_mm', 'uv_index', 'light_level', 'battery_charging']);
            expect(Object.keys(values)).to.have.members(ids);
            expect(values).to.deep.equal({ distance_mm: 1000, uv_index: 3, light_level: 2, battery_charging: true });
        });

        it('for several values of the same kind', () => {
            // temperature 25.06 °C (0x02) and 25.0 °C (0x45)
            const context = contextOf('4002ca0945fa00');
            const objects = plugin.defineObjects(context)!;
            const values = plugin.getValues(context)!;

            expect(objects.states.map(s => s.id)).to.deep.equal(['temperature', 'temperature_2']);
            expect(values).to.deep.equal({ temperature: 25.06, temperature_2: 25 });
        });
    });

    it('names the levels of the light level', () => {
        const objects = plugin.defineObjects(contextOf('406401'))!;
        expect(objects.states[0].common!.states).to.deep.equal({ 0: 'dark', 1: 'twilight', 2: 'bright' });
    });

    it('creates the states of the values before an unsupported object ID', () => {
        const context = contextOf('400164f90102');
        expect(plugin.getValues(context)).to.deep.equal({ battery: 100 });
    });
});
