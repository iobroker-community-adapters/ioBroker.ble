import { expect } from 'chai';
import goveePlugin from '../plugins/govee';
import { parseAdvertisementData } from './ad-parser';
import { matchesServices } from './nearby';

describe('advertisements with several manufacturer blocks', () => {
    // Govee H5075: the measurement, followed by an Apple iBeacon block
    const govee = '09ff88ec0003d5a2380006ff4c0002150a';
    const peripheral: any = { advertisement: parseAdvertisementData(Buffer.from(govee, 'hex')) };

    it('keeps all blocks, the last one as manufacturerData', () => {
        expect(peripheral.advertisement.manufacturerData.toString('hex')).to.equal('4c0002150a');
        expect(peripheral.advertisement.manufacturerDataBlocks).to.have.length(2);
    });

    it('finds the measurement and passes the filter of its company', () => {
        expect(matchesServices(peripheral, ['fe95'], [0xec88])).to.be.true;
        expect(goveePlugin.createContext(peripheral)).to.deep.include({ battery: 56 });
    });

    it('adds no list for a single block', () => {
        expect(parseAdvertisementData(Buffer.from('03ff88ec', 'hex'))).not.to.have.property('manufacturerDataBlocks');
    });
});
