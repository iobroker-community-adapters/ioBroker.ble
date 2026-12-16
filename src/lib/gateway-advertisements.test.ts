import { expect } from 'chai';
import { parseAdvertisementData } from './ad-parser';
import {
    MAX_ADVERTISEMENTS_PER_MESSAGE,
    PushedGateways,
    decodeBase64,
    normalizeAddress,
    parseGatewayAdvertisements,
    type ParsedAdvertisements,
} from './gateway-advertisements';
import { matchesServices } from './nearby';

/**
 * A pvvx thermometer: the flags (020106), the custom service data of 181a (1316 1a18, 16 bytes: MAC,
 * temperature, humidity, voltage, battery, counter, flags) and the complete name "ATC_123456" (0b09 ...)
 */
const PVVX = Buffer.from('020106' + '13161a1856341238c1a4e408ac111a0b5b01050a' + '0b094154435f313233343536', 'hex');

function parsed(result: ReturnType<typeof parseGatewayAdvertisements>): ParsedAdvertisements {
    if ('error' in result) {
        throw new Error(`unexpected error: ${JSON.stringify(result.error)}`);
    }
    return result;
}

describe('parseAdvertisementData()', () => {
    it('reads service data, the name and the flags of a pvvx thermometer', () => {
        const ad = parseAdvertisementData(PVVX);
        expect(ad.localName).to.equal('ATC_123456');
        expect(ad.serviceData).to.have.length(1);
        expect(ad.serviceData[0].uuid).to.equal('181a');
        expect(ad.serviceData[0].data.toString('hex')).to.equal('56341238c1a4e408ac111a0b5b01050a');
        expect(ad.serviceUuids).to.deep.equal([]);
        expect(ad.manufacturerData).to.equal(undefined);
    });

    it('reads UUIDs of every width little endian and keeps the last manufacturer data block', () => {
        const ad = parseAdvertisementData(
            Buffer.from(
                '05' +
                    '02' +
                    '0f180a18' + // 180f, 180a
                    '05' +
                    '05' +
                    '78563412' + // 12345678
                    '11' +
                    '07' +
                    '00112233445566778899aabbccddeeff' +
                    '04' +
                    'ff' +
                    '4c0001' +
                    '04' +
                    'ff' +
                    '99040a' +
                    '02' +
                    '0a' +
                    'f4', // -12 dBm
                'hex',
            ),
        );
        expect(ad.serviceUuids).to.deep.equal(['180f', '180a', '12345678', 'ffeeddccbbaa99887766554433221100']);
        expect(ad.manufacturerData.toString('hex')).to.equal('99040a');
        expect(ad.txPowerLevel).to.equal(-12);
    });

    it('stops at a structure that does not fit and keeps what was read', () => {
        const ad = parseAdvertisementData(Buffer.from('0409414243' + '0516aabb', 'hex'));
        expect(ad.localName).to.equal('ABC');
        expect(ad.serviceData).to.deep.equal([]);
    });

    it('ignores service data shorter than its UUID', () => {
        const ad = parseAdvertisementData(Buffer.from('021612', 'hex'));
        expect(ad.serviceData).to.deep.equal([]);
    });
});

describe('normalizeAddress()', () => {
    it('accepts colons, dashes, no separators and upper case', () => {
        expect(normalizeAddress('A4:C1:38:12:34:56')).to.equal('a4:c1:38:12:34:56');
        expect(normalizeAddress('a4-c1-38-12-34-56')).to.equal('a4:c1:38:12:34:56');
        expect(normalizeAddress('a4c138123456')).to.equal('a4:c1:38:12:34:56');
    });

    it('refuses everything else', () => {
        expect(normalizeAddress('a4:c1:38:12:34')).to.equal(undefined);
        expect(normalizeAddress('zz:c1:38:12:34:56')).to.equal(undefined);
        expect(normalizeAddress(42)).to.equal(undefined);
    });
});

describe('decodeBase64()', () => {
    it('decodes canonical base64 only', () => {
        expect(decodeBase64('AQID')?.toString('hex')).to.equal('010203');
        expect(decodeBase64('AQI=')?.toString('hex')).to.equal('0102');
        expect(decodeBase64('AQI')).to.equal(undefined);
        expect(decodeBase64('AQ-D')).to.equal(undefined);
        expect(decodeBase64(null)).to.equal(undefined);
    });
});

describe('parseGatewayAdvertisements()', () => {
    it('turns an item into what the scan process delivers', () => {
        const result = parsed(
            parseGatewayAdvertisements('web.0', {
                gatewayId: 'Pixel-8',
                items: [
                    {
                        address: 'A4:C1:38:12:34:56',
                        addressType: 'public',
                        rssi: -67,
                        connectable: false,
                        data: PVVX.toString('base64'),
                    },
                ],
            }),
        );
        expect(result.gatewayId).to.equal('web.0:Pixel-8');
        expect(result.rejected).to.equal(0);
        const [p] = result.peripherals;
        expect(p.id).to.equal('a4c138123456');
        expect(p.uuid).to.equal('a4c138123456');
        expect(p.address).to.equal('a4:c1:38:12:34:56');
        expect(p.addressType).to.equal('public');
        expect(p.rssi).to.equal(-67);
        expect(p.connectable).to.equal(false);
        expect(p.advertisement.localName).to.equal('ATC_123456');
        // The monitored services choose it as they choose a scanned one
        expect(matchesServices(p, ['181a'])).to.equal(true);
        expect(matchesServices(p, ['fcd2'])).to.equal(false);
    });

    it('counts invalid items and keeps the rest', () => {
        const result = parsed(
            parseGatewayAdvertisements('web.0', {
                gatewayId: 'tablet',
                items: [
                    { address: 'nope', rssi: -60, data: 'AQID' },
                    { address: 'a4:c1:38:12:34:56', rssi: 'loud', data: 'AQID' },
                    { address: 'a4:c1:38:12:34:56', rssi: -60, data: 'not base64!' },
                    { address: 'a4:c1:38:12:34:56', rssi: -60, data: 'A'.repeat(4000) },
                    null,
                    { address: 'a4:c1:38:12:34:56', rssi: -60, data: '' },
                ],
            }),
        );
        expect(result.rejected).to.equal(5);
        expect(result.peripherals).to.have.length(1);
        expect(result.peripherals[0].addressType).to.equal('unknown');
    });

    it('refuses a message without a valid gatewayId or items', () => {
        for (const payload of [
            null,
            'text',
            { items: [] },
            { gatewayId: 'with space', items: [] },
            { gatewayId: 'x'.repeat(65), items: [] },
            { gatewayId: 'ok' },
            { gatewayId: 'ok', items: new Array(MAX_ADVERTISEMENTS_PER_MESSAGE + 1).fill({}) },
        ]) {
            const result = parseGatewayAdvertisements('web.0', payload);
            expect(result).to.have.property('error').that.has.property('code', 'INVALID_PAYLOAD');
        }
    });
});

describe('PushedGateways', () => {
    it('reports a gateway when it is new and again after it went quiet', () => {
        const gateways = new PushedGateways(1000);
        expect(gateways.seen('web.0:a', 0)).to.equal(true);
        expect(gateways.seen('web.0:a', 500)).to.equal(false);
        expect(gateways.active(1200)).to.equal(true);
        expect(gateways.sweep(1200)).to.deep.equal([]);
        expect(gateways.sweep(1600)).to.deep.equal(['web.0:a']);
        expect(gateways.sweep(1700)).to.deep.equal([]);
        expect(gateways.active(1700)).to.equal(false);
        expect(gateways.seen('web.0:a', 1800)).to.equal(true);
        expect(gateways.active(1800)).to.equal(true);
    });
});
