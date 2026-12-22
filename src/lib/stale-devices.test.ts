import { expect } from 'chai';
import { staleDevices } from './stale-devices';

describe('stale devices => ', () => {
    it('keeps devices that are recent, of unknown age or in use', () => {
        const day = 24 * 3600_000;
        const devices = [
            { id: 'old', lastSeen: 0, used: false },
            { id: 'recent', lastSeen: 95 * day, used: false },
            { id: 'unknown', lastSeen: undefined, used: false },
            { id: 'used', lastSeen: 0, used: true },
        ];
        expect(staleDevices(devices, 30, 100 * day)).to.deep.equal(['old']);
    });
});
