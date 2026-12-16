import { expect } from 'chai';
import plugin from './qingping';
import { Global as _ } from '../lib/global';

_['_adapter'] = { log: { debug: () => {} } } as any;

// a real frame of a Qingping temperature and humidity sensor: 22.7 °C, 42.6 %, battery 77 %
const QINGPING_FRAME = '08108b8182342d580104e300aa0102014d';
// a frame of another device with the same service data: motion record and battery, no temperature/humidity
const MOTION_SENSOR_FRAME = '08128b8182342d5808010102014d';
// a Xiaomi MiBeacon frame
const XIAOMI_FRAME = '71205b04d4281061c8593f090610023002';

function peripheralWith(uuid: string, hex: string, address = 'the:address:no:longer:matters'): any {
    return {
        advertisement: { serviceData: [{ uuid, data: Buffer.from(hex, 'hex') }] },
        address,
    };
}

describe('qingping plugin => ', () => {
    it('scans for the service data fdcd', () => {
        expect(plugin.advertisedServices).to.deep.equal(['fdcd']);
    });

    describe('correctly detects which peripherals should be handled => ', () => {
        it('yes: Valid advertisement data', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fdcd',
                            data: Buffer.from(QINGPING_FRAME, 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(plugin.isHandling(peripheral as any)).to.be.true;
        });

        it('yes: The service data is not tested again after a successful check', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [{ uuid: 'fdcd', data: Buffer.from([]) }],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(plugin.isHandling(peripheral as any)).to.be.true;
        });

        it('no: Valid advertisement data, but wrong UUID', () => {
            expect(plugin.isHandling(peripheralWith('fdce', QINGPING_FRAME, 'another:address'))).to.be.false;
        });

        it('no: fdcd frame of a device without temperature and humidity', () => {
            expect(plugin.isHandling(peripheralWith('fdcd', MOTION_SENSOR_FRAME, 'motion:sensor'))).to.be.false;
        });

        it('no: fdcd with data of another protocol', () => {
            expect(plugin.isHandling(peripheralWith('fdcd', XIAOMI_FRAME, 'xiaomi:sensor'))).to.be.false;
        });

        it('no: invalid advertisement data', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fdce',
                            data: Buffer.from('invaliddata', 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(plugin.isHandling(peripheral as any)).to.be.false;
        });

        it('no: no service data', () => {
            const peripheral = {
                advertisement: {},
                address: 'the:address:no:longer:matters',
            };
            expect(plugin.isHandling(peripheral as any)).to.be.false;
        });
    });

    describe('createContext => ', () => {
        it('creates context with valid data', () => {
            const context = plugin.createContext(peripheralWith('fdcd', QINGPING_FRAME));
            expect(context).to.deep.equal({ event: { temperature: 22.7, humidity: 42.6, battery: 77 } });
        });

        it('returns undefined for a frame of another Qingping device', () => {
            expect(plugin.createContext(peripheralWith('fdcd', MOTION_SENSOR_FRAME))).to.be.undefined;
        });

        it('returns undefined for data of another protocol', () => {
            expect(plugin.createContext(peripheralWith('fdcd', XIAOMI_FRAME))).to.be.undefined;
        });

        it('returns undefined for invalid data', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fdcd',
                            data: Buffer.from('invaliddata', 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            const context = plugin.createContext(peripheral as any);
            expect(context).to.be.undefined;
        });
    });

    describe('defineObjects => ', () => {
        it('defines objects correctly', () => {
            const context = {
                event: {
                    temperature: 25.5,
                    humidity: 60,
                    battery: 90,
                },
            };
            const objects = plugin.defineObjects(context);
            expect(objects).to.have.property('device');
            expect(objects).to.have.property('states').with.lengthOf(3);
            expect(objects!.states.map(s => [s.id, s.common!.role])).to.deep.equal([
                ['temperature', 'value.temperature'],
                ['humidity', 'value.humidity'],
                ['battery', 'value.battery'],
            ]);
        });

        it('defines no battery state without battery value', () => {
            const objects = plugin.defineObjects({ event: { temperature: 25.5, humidity: 60 } });
            expect(objects!.states.map(s => s.id)).to.deep.equal(['temperature', 'humidity']);
        });

        it('returns undefined for undefined context', () => {
            const objects = plugin.defineObjects(undefined as any);
            expect(objects).to.be.undefined;
        });
    });

    describe('getValues => ', () => {
        it('returns event values correctly', () => {
            const context = {
                event: {
                    temperature: 25.5,
                    humidity: 60,
                    battery: 90,
                },
            };
            const values = plugin.getValues(context);
            expect(values).to.deep.equal(context.event);
        });

        it('returns undefined for undefined context', () => {
            const values = plugin.getValues(undefined as any);
            expect(values).to.be.undefined;
        });
    });
});
