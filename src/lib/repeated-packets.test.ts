import { expect } from 'chai';
import { RepeatedPackets, SAME_CONTENT_MS } from './repeated-packets';

function packet(data: string, { address = 'a', manufacturer = '' } = {}): any {
    return {
        address,
        advertisement: {
            serviceData: [{ uuid: 'fcd2', data: Buffer.from(data, 'hex') }],
            manufacturerData: manufacturer ? Buffer.from(manufacturer, 'hex') : undefined,
        },
    };
}

describe('repeated packets => ', () => {
    it('handles the same bytes of a device once per second', () => {
        const packets = new RepeatedPackets();
        expect(packets.isRepeated(packet('01'), 0)).to.be.false;
        expect(packets.isRepeated(packet('01'), SAME_CONTENT_MS - 1)).to.be.true;
        // counted from the handled packet, so unchanged values are still updated
        expect(packets.isRepeated(packet('01'), SAME_CONTENT_MS)).to.be.false;
    });

    it('distinguishes devices, service data and manufacturer data', () => {
        const packets = new RepeatedPackets();
        for (const other of [
            packet('01'),
            packet('02'),
            packet('01', { address: 'b' }),
            packet('01', { manufacturer: '01' }),
        ]) {
            expect(packets.isRepeated(other, 0)).to.be.false;
        }
        // several packets that another receiver delivers in the same order
        expect(packets.isRepeated(packet('01'), 10)).to.be.true;
        expect(packets.isRepeated(packet('02'), 11)).to.be.true;
    });

    it('accepts packets without data', () => {
        const packets = new RepeatedPackets();
        const empty: any = { address: 'a', advertisement: {} };
        expect(packets.isRepeated(empty, 0)).to.be.false;
        expect(packets.isRepeated(empty, 1)).to.be.true;
    });
});
