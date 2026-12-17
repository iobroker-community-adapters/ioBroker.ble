/* eslint-disable @typescript-eslint/no-namespace */
import type { Peripheral } from '@stoprocent/noble';
import * as proxyquireModule from 'proxyquire';
import { createGlobalMock } from '../../../test/mocks/global';
import type ruuviTagPlugin from '../ruuvi-tag';

// import mocks
const proxyquire = proxyquireModule.noPreserveCache();

namespace mocks {
    export const global = createGlobalMock({});
    // export const adapter = global.Global.adapter;
    // export const database = global.Global.database;
    // export const customSubscriptions = createCustomSubscriptionsMock();
}

const plugin = proxyquire<typeof ruuviTagPlugin>('../ruuvi-tag', {
    '../lib/global': mocks.global,
});

describe('ruuvi-tag protocol (service data) => ', () => {
    // a real packet:
    const peripheral = {
        id: 'c0cd266001a0',
        address: 'c0:cd:26:60:01:a0',
        addressType: 'random',
        connectable: false,
        advertisement: {
            serviceData: [
                {
                    uuid: 'feaa',
                    data: Buffer.from([
                        16, 249, 3, 114, 117, 117, 46, 118, 105, 47, 35, 66, 76, 103, 67, 65, 77, 73, 107, 70,
                    ]),
                },
            ],
            serviceUuids: ['feaa'],
        },
        rssi: -91,
        state: 'disconnected',
    } as Peripheral;
    it('should be handling the packet', () => {
        plugin.isHandling(peripheral).should.be.true;
        // also for repeated tests
        plugin.isHandling(peripheral).should.be.true;
    });
});

describe('ruuvi-tag protocol (manufacturer data) => ', () => {
    // a real packet:
    const peripheral = {
        id: 'c0cd266001a0',
        address: 'c0:cd:26:60:01:a0',
        addressType: 'random',
        connectable: false,
        advertisement: {
            manufacturerData: Buffer.from('990403581b08baa8ffc3004303f90bb3', 'hex'),
            serviceData: [],
            serviceUuids: [],
        },
        rssi: -91,
        state: 'disconnected',
    } as any as Peripheral;
    it('should be handling the packet', () => {
        plugin.isHandling(peripheral).should.be.true;
        // also for repeated tests
        plugin.isHandling(peripheral).should.be.true;
    });
    it('decodes manufacturer-only packets without a serviceData property', () => {
        const { serviceData: _serviceData, ...advertisement } = peripheral.advertisement as any;
        const packet = { ...peripheral, advertisement } as any as Peripheral;
        plugin.isHandling(packet).should.be.true;
        const context = plugin.createContext(packet)!;
        context.should.include({ dataFormat: 3, humidity: 44 });
    });

    it('accepts a valid frame immediately after an empty frame from the same device', () => {
        const packet = { ...peripheral, id: 'initially-empty', advertisement: {} } as any as Peripheral;
        plugin.isHandling(packet).should.be.false;
        plugin.isHandling({ ...peripheral, id: packet.id }).should.be.true;
    });

    it('checks each frame even after the device has sent valid Ruuvi data', () => {
        plugin.isHandling(peripheral).should.be.true;
        for (const manufacturerData of [undefined, Buffer.from('4c000215', 'hex'), Buffer.from('990403', 'hex')]) {
            const packet = {
                ...peripheral,
                advertisement: { serviceData: [], manufacturerData },
            } as any as Peripheral;
            plugin.isHandling(packet).should.be.false;
        }
        plugin.isHandling(peripheral).should.be.true;
    });

    it('asks for the manufacturer data of Ruuvi (0x0499) when scanning', () => {
        plugin.manufacturerIds!.should.deep.equal([0x0499]);
    });
});
