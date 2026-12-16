import { expect } from 'chai';
import { Global as _ } from '../lib/global';
import xiaomiPlugin from './xiaomi';

describe('xiaomi plugin => ', () => {
    describe('correctly detects which peripherals should be handled => ', () => {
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
