import { expect } from 'chai';
import { Global as _ } from '../lib/global';
import type {} from '../lib/adapter-config';
import plugin from './bthome';

function contextOf(hex: string, address = 'a4:c1:38:12:34:56'): any {
    return plugin.createContext({
        address,
        advertisement: { serviceData: [{ uuid: 'fcd2', data: Buffer.from(hex, 'hex') }] },
    } as any);
}

describe('bthome plugin => ', () => {
    before(() => {
        _['_adapter'] = { log: { debug: () => {} }, config: {} } as any;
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

    it('marks a device with the default name of the pvvx firmware', () => {
        const native = (localName?: string): unknown => {
            const context = plugin.createContext({
                address: 'a4:c1:38:12:34:56',
                advertisement: { localName, serviceData: [{ uuid: 'fcd2', data: Buffer.from('4002ca09', 'hex') }] },
            } as any);
            return plugin.defineObjects(context)!.device.native;
        };
        expect(native('ATC_123456')).to.deep.equal({ sensor: 'pvvx' });
        expect(native('Kitchen')).to.be.undefined;
        expect(native()).to.be.undefined;
    });

    it('skips the copies of a packet and reports every new press', () => {
        // packet ID 7 and 8, the same press
        const first = contextOf('4000073a01');
        expect(plugin.getValues(first)).to.deep.equal({ button: 'press' });
        expect(plugin.getEvents!(first)).to.deep.equal(['button']);
        expect(contextOf('4000073a01')).to.be.undefined;
        expect(plugin.getEvents!(contextOf('4000083a01'))).to.deep.equal(['button']);
        // a late copy of the first one
        expect(contextOf('4000073a01')).to.be.undefined;
    });

    it('names no events when a device keeps sending its last packet', () => {
        const address = 'a4:c1:38:00:00:11';
        const { now } = Date;
        try {
            expect(plugin.getEvents!(contextOf('4000143a01', address))).to.deep.equal(['button']);
            Date.now = () => now() + 5000;
            // The values are still updated
            const repeated = contextOf('4000143a01', address);
            expect(plugin.getValues(repeated)).to.deep.equal({ button: 'press' });
            expect(plugin.getEvents!(repeated)).to.deep.equal([]);
            expect(plugin.getEvents!(contextOf('4000153a01', address))).to.deep.equal(['button']);
        } finally {
            Date.now = now;
        }
    });

    it('names only the buttons and dimmers with an event', () => {
        // no event of the first button, press of the second one, dimmer rotated by 3 steps, temperature
        const context = contextOf('40000902ca093a003a013c0103');
        const events = plugin.getEvents!(context);
        expect(events).to.deep.equal(['button_2', 'dimmer', 'dimmer_steps']);
        const values = plugin.getValues(context)!;
        expect(events.map(id => values[id])).to.deep.equal(['press', 'rotate left', 3]);
    });

    it('names no events without a packet ID, as copies are not recognized then', () => {
        expect(plugin.getEvents!(contextOf('403a01'))).to.deep.equal([]);
        expect(contextOf('403a01')).to.exist;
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

describe('encrypted BTHome advertisements => ', () => {
    // Published test vector: https://bthome.io/encryption/
    const mac = '54:48:e6:8f:80:a5';
    const key = '231d39c1-d7cc-1ab1-aee2-24cd096db932';
    const encrypted = '41e445f3c9962b332211006c7c4519';
    const button = '45b91c342211000bc21df1';
    const newer = '415121e2839ee835221100cc3739bc';
    const clear = '4002ca0903bf13';

    let configured = 0;

    // the plugin reloads its devices, and forgets their counters, when the configuration text changes
    function configure(bindkey?: string): void {
        _['_adapter'] = {
            log: { debug: () => {}, warn: () => {} },
            config: {
                bthomeBindkeys: bindkey
                    ? JSON.stringify([{ address: mac.toUpperCase(), key: bindkey, row: ++configured }])
                    : undefined,
            },
        } as any;
    }

    function process(hex: string, address = mac): any {
        return plugin.createContext({
            address,
            advertisement: { serviceData: [{ uuid: 'fcd2', data: Buffer.from(hex, 'hex') }] },
        } as any);
    }

    beforeEach(() => configure(key));

    it('authenticates the specification vector and decodes the measurements', () => {
        const context = process(encrypted);
        expect(context.multilevelSensors.map((s: any) => [s.label, s.value])).to.deep.equal([
            ['temperature', 25.06],
            ['humidity', 50.55],
        ]);
    });

    it('decodes a button event and ignores repeated and older counters', () => {
        expect(process(button).events).to.have.length(1);
        expect(process(button)).to.be.undefined;
        expect(process(encrypted)).to.be.undefined;
        expect(process(newer)).to.exist;
    });

    it('ignores corrupt or truncated frames without advancing the counter', () => {
        expect(process(`${newer.slice(0, -2)}00`)).to.be.undefined;
        expect(process(encrypted.slice(0, 16))).to.be.undefined;
        expect(process(encrypted)).to.exist;
    });

    it('needs the matching bindkey and keeps unencrypted frames working for other devices', () => {
        // without a key the device is recorded, but without values
        const locked = { multilevelSensors: [], binarySensors: [], specialSensors: [], events: [] };
        expect(process(encrypted, '54:48:e6:8f:80:a6')).to.deep.equal(locked);
        configure('00'.repeat(16));
        expect(process(encrypted)).to.be.undefined;
        configure();
        expect(process(encrypted)).to.deep.equal(locked);
        expect(process(clear)).to.exist;
    });

    it('rejects an unencrypted frame from a device that has a bindkey', () => {
        expect(process(clear)).to.be.undefined;
    });
});
