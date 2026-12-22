import { expect } from 'chai';
import { getBindkey, parseBindkey, remainingTable, setDeviceBindkey } from './bindkeys';

describe('bindkeys => ', () => {
    const table = JSON.stringify([
        { address: 'A4:C1:38:00:00:01', key: '0123456789ABCDEF01234567' },
        { address: 'a4c138000002', key: 'no key' },
    ]);
    const address = 'a4:c1:38:00:00:01';

    afterEach(() => setDeviceBindkey(address, undefined));

    it('uses the table until the device has its own setting', () => {
        expect(getBindkey(address, table)).to.equal('0123456789abcdef01234567');
        setDeviceBindkey(address, 'ffffffffffffffffffffffffffffffff');
        expect(getBindkey(address, table)).to.equal('ffffffffffffffffffffffffffffffff');
        setDeviceBindkey(address, '');
        expect(getBindkey(address, table)).to.be.undefined;
    });

    it('accepts 24 or 32 digits and the UUID notation', () => {
        expect(parseBindkey('231d39c1-d7cc-1ab1-aee2-24cd096db932')).to.equal('231d39c1d7cc1ab1aee224cd096db932');
        expect(parseBindkey('1234')).to.be.undefined;
    });

    it('removes the rows that were taken over', () => {
        expect(remainingTable(table, () => false)).to.be.undefined;
        const rest = remainingTable(table, mac => mac === 'a4c138000001');
        expect(JSON.parse(rest!)).to.have.length(1);
    });
});
