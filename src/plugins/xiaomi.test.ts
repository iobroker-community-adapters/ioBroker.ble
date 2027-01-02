import { expect } from 'chai';
import { Global as _ } from '../lib/global';
import xiaomiPlugin from './xiaomi';

describe('xiaomi plugin => ', () => {
    describe('correctly detects which peripherals should be handled => ', () => {
        let adapter: unknown;
        before(() => {
            adapter = _['_adapter'];
            _['_adapter'] = { log: { debug: () => {}, warn: () => {} }, config: {} } as any;
        });
        after(() => {
            _['_adapter'] = adapter as any;
        });

        it('yes: Valid advertisement data', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fe95',
                            data: Buffer.from('70205b04d4281061c8593f090610023002', 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(xiaomiPlugin.isHandling(peripheral as any)).to.be.true;
        });

        it('yes: The service data is not tested again after a successful check', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [{ uuid: 'fe95', data: Buffer.from([]) }],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(xiaomiPlugin.isHandling(peripheral as any)).to.be.true;
        });

        it('no: Valid advertisement data, but wrong UUID', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fe96',
                            data: Buffer.from('70205b04d4281061c8593f090610023002', 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(xiaomiPlugin.isHandling(peripheral as any)).to.be.false;
        });

        it('no: invalid advertisement data', () => {
            const peripheral = {
                advertisement: {
                    serviceData: [
                        {
                            uuid: 'fe96',
                            data: Buffer.from('71205b04d4281061c8593f090610023002', 'hex'),
                        },
                    ],
                },
                address: 'the:address:no:longer:matters',
            };
            expect(xiaomiPlugin.isHandling(peripheral as any)).to.be.false;
        });

        it('handles a pvvx event after a status-only frame from the same device', () => {
            const peripheral = {
                advertisement: { serviceData: [{ uuid: 'fe95', data: Buffer.from('10306f0601d36e14342d58', 'hex') }] },
                address: '58:2d:34:14:6e:d3',
            } as any;
            xiaomiPlugin.isHandling(peripheral).should.be.false;
            // Captured in issue #750: this packet carries a battery event
            peripheral.advertisement.serviceData[0].data = Buffer.from('50306f0602d36e14342d580a10016401a801', 'hex');
            xiaomiPlugin.isHandling(peripheral).should.be.true;
            expect(xiaomiPlugin.getValues(xiaomiPlugin.createContext(peripheral))).to.deep.equal({ battery: 100 });
        });

        it('keeps a device recognized for an hour after its last valid event', () => {
            const now = Date.now;
            let time = now();
            Date.now = () => time;
            try {
                const peripheral = {
                    advertisement: {
                        serviceData: [
                            { uuid: 'fe95', data: Buffer.from('50306f0602d36e14342d590a10016401a801', 'hex') },
                        ],
                    },
                    address: '59:2d:34:14:6e:d3',
                } as any;
                xiaomiPlugin.isHandling(peripheral).should.be.true;
                time += 50 * 60 * 1000;
                expect(xiaomiPlugin.createContext(peripheral)).to.deep.equal({ event: { battery: 100 } });
                // 100 minutes after the first check, but 50 minutes after the last event: a status frame stays here
                time += 50 * 60 * 1000;
                peripheral.advertisement.serviceData[0].data = Buffer.from('10306f0601d36e14342d59', 'hex');
                xiaomiPlugin.isHandling(peripheral).should.be.true;
            } finally {
                Date.now = now;
            }
        });

        it('skips the copies of a frame and older frames of the same device', () => {
            const event = (counter: string, address = 'a4:c1:38:5b:59:c8'): unknown =>
                xiaomiPlugin.createContext({
                    address,
                    advertisement: {
                        serviceData: [
                            { uuid: 'fe95', data: Buffer.from(`70205b04${counter}281061c8593f090610023002`, 'hex') },
                        ],
                    },
                } as any);
            expect(event('10')).to.exist;
            expect(event('10')).to.be.undefined;
            expect(event('0f')).to.be.undefined;
            expect(event('11')).to.exist;
            expect(event('11', 'a4:c1:38:00:00:09')).to.exist;
        });

        it('names no events when a dimmer keeps sending its last frame', () => {
            const eventsOf = (...counters: string[]): string[] =>
                xiaomiPlugin.getEvents!(
                    xiaomiPlugin.createContext({
                        address: 'a4:c1:38:00:00:10',
                        advertisement: {
                            serviceData: counters.map(counter => ({
                                uuid: 'fe95',
                                data: Buffer.from(`7020b603${counter}10000038c1a409011003000100`, 'hex'),
                            })),
                        },
                    } as any),
                );
            const { now } = Date;
            try {
                expect(eventsOf('10')).to.deep.equal(['dimmerAction']);
                Date.now = () => now() + 5000;
                expect(eventsOf('10')).to.deep.equal([]);
                Date.now = () => now() + 10000;
                // the last frame together with a new one
                expect(eventsOf('10', '11')).to.deep.equal(['dimmerAction']);
            } finally {
                Date.now = now;
            }
        });

        it('names the actions of a dimmer as events, but not its battery', () => {
            const event = { dimmerAction: 'rotate left', dimmerSteps: 2, battery: 90 };
            expect(xiaomiPlugin.getEvents!({ event })).to.deep.equal(['dimmerAction', 'dimmerSteps']);
        });

        it('no: no service data', () => {
            const peripheral = {
                advertisement: {},
                address: 'the:address:no:longer:matters',
            };
            expect(xiaomiPlugin.isHandling(peripheral as any)).to.be.false;
        });
    });

    describe('repeated MiBeacon data => ', () => {
        before(() => {
            _['_adapter'] = { log: { debug: () => {} } } as any;
        });

        it('keeps the latest temperature and humidity when a scan contains several frames', () => {
            // The first and later FE95 readings of #518, with the MAC anonymized
            const peripheral = {
                address: 'aa:bb:cc:dd:ee:ff',
                advertisement: {
                    serviceData: [
                        { uuid: 'fe95', data: Buffer.from('5020aa0144ffeeddccbbaa0d1004bd002a02', 'hex') },
                        { uuid: 'ffff', data: Buffer.alloc(6) },
                        { uuid: 'fe95', data: Buffer.from('5020aa0156ffeeddccbbaa0d1004be002902', 'hex') },
                        { uuid: 'fe95', data: Buffer.from('5020aa0157ffeeddccbbaa041002bf00', 'hex') },
                        { uuid: 'fe95', data: Buffer.from('5020aa01', 'hex') },
                    ],
                },
            } as any;
            expect(xiaomiPlugin.isHandling(peripheral)).to.be.true;
            expect(xiaomiPlugin.getValues(xiaomiPlugin.createContext(peripheral))).to.deep.equal({
                temperature: 19.1,
                humidity: 55.3,
            });
        });

        it('handles a valid frame after an incomplete one', () => {
            const peripheral = {
                address: 'aa:bb:cc:dd:ee:00',
                advertisement: {
                    serviceData: [
                        { uuid: 'fe95', data: Buffer.from('5020aa01', 'hex') },
                        { uuid: 'fe95', data: Buffer.from('5020aa0157ffeeddccbbaa041002bf00', 'hex') },
                    ],
                },
            } as any;
            expect(xiaomiPlugin.isHandling(peripheral)).to.be.true;
        });
    });

    describe('defineObjects => ', () => {
        before(() => {
            _['_adapter'] = { log: { debug: () => {} } } as any;
        });

        it('defines the states of the mosquito repellent', () => {
            const objects = xiaomiPlugin.defineObjects({ event: { switch: true, consumable: 75 } })!;
            expect(objects.states.map(s => [s.id, s.common!.type, s.common!.unit])).to.deep.equal([
                ['switch', 'boolean', undefined],
                ['consumable', 'number', '%'],
            ]);
            expect(xiaomiPlugin.getValues({ event: { switch: true, consumable: 75 } })).to.deep.equal({
                switch: true,
                consumable: 75,
            });
        });
    });
});

describe('Xiaomi Door and Window Sensor 2 => ', () => {
    const address = 'e4:aa:ec:81:21:ae';

    before(() => {
        _['_adapter'] = {
            log: { debug: () => {}, warn: () => {} },
            config: { xiaomiBindkeys: JSON.stringify([{ address, key: '017e52d2684779298709b117c0a75a7b' }]) },
        } as any;
    });

    function advertisement(hex: string, from = address): any {
        return {
            address: from,
            advertisement: { serviceData: [{ uuid: 'fe95', data: Buffer.from(hex, 'hex') }] },
        };
    }

    it('authenticates a captured MiBeacon v5 packet and publishes boolean contact states', () => {
        const packet = advertisement('58588b09a3ae2181ecaae40e2c553c040000d28a500c');
        expect(xiaomiPlugin.isHandling(packet)).to.be.true;
        const context = xiaomiPlugin.createContext(packet)!;

        expect(xiaomiPlugin.getValues(context)).to.deep.equal({ contactOpen: true, doorLeftOpen: true });
        expect(
            xiaomiPlugin.defineObjects(context)?.states.map(({ id, common }) => [id, common?.type, common?.role]),
        ).to.deep.equal([
            ['contactOpen', 'boolean', 'sensor.door'],
            ['doorLeftOpen', 'boolean', 'indicator.alarm'],
        ]);
    });

    it('is not handled without the bindkey of the device', () => {
        const packet = advertisement('58588b09a3ae2181ecaae40e2c553c040000d28a500c', 'aa:bb:cc:dd:ee:01');
        expect(xiaomiPlugin.isHandling(packet)).to.be.false;
    });
});
