import { expect } from 'chai';
import plugin from './igrill';

describe('igrill plugin => ', () => {
    const service = '63c700004a82426195ff92cf32477861';

    it('handles peripherals advertising the iGrill mini service', () => {
        expect(plugin.isHandling({ id: 'a', address: 'a', advertisement: { serviceUuids: [service] } } as never)).to.be
            .true;
    });

    it('ignores other peripherals', () => {
        expect(plugin.isHandling({ id: 'a', address: 'a', advertisement: { serviceUuids: ['180f'] } } as never)).to.be
            .false;
        expect(plugin.isHandling({ id: 'a', address: 'a', advertisement: {} } as never)).to.be.false;
    });

    it('requests the service in scan filters', () => {
        expect(plugin.advertisedServices).to.deep.equal([service]);
    });
});
