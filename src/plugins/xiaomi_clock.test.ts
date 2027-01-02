import { expect } from 'chai';
import { Global as _ } from '../lib/global';
import xiaomiPlugin from './xiaomi';

describe('LYWSD02 clock detection => ', () => {
    before(() => {
        _['_adapter'] = { log: { debug: () => {} }, config: {} } as any;
    });

    const native = (hex: string): unknown => {
        const context = xiaomiPlugin.createContext({
            address: 'a4:c1:38:00:00:01',
            advertisement: { serviceData: [{ uuid: 'fe95', data: Buffer.from(hex, 'hex') }] },
        } as any)!;
        return xiaomiPlugin.defineObjects(context)?.device.native;
    };

    it('marks the device as a clock by its product ID', () => {
        // temperature events of product 0x045b and of another one
        expect(native('70205b04d4281061c8593f090410021001')).to.deep.equal({ sensor: 'lywsd02' });
        expect(native('7020aa01d5281061c8593f090410021001')).to.be.undefined;
    });
});
