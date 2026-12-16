import { expect } from 'chai';
import { BTHomeAdvertisement } from './bthome_protocol';

function assertMultilevelSensor(packet: BTHomeAdvertisement, label: string, value: number): void {
    const sensor = packet.multilevelSensors.find(s => s.label === label);
    expect(sensor).to.exist;
    expect(sensor!.value).to.equal(value);
}

function assertBinarySensor(packet: BTHomeAdvertisement, label: string, value: boolean): void {
    const sensor = packet.binarySensors.find(s => s.label === label);
    expect(sensor).to.exist;
    expect(sensor!.value).to.equal(value);
}

describe('bthome protocol => ', () => {
    describe('packets should be parsed correctly => ', () => {
        it('incomplete packet', () => {
            function create(hex: string): BTHomeAdvertisement {
                return new BTHomeAdvertisement(Buffer.from(hex, 'hex'));
            }
            expect(() => create('')).to.throw('1 byte');
        });

        it('Test 1', () => {
            const frame = Buffer.from('44009801640558020021013a01', 'hex');
            const parsed = new BTHomeAdvertisement(frame);

            parsed.packetId!.should.equal(0x98);
            assertMultilevelSensor(parsed, 'battery', 100);
            assertMultilevelSensor(parsed, 'illuminance', 6);
            assertBinarySensor(parsed, 'motion', true);

            parsed.events.should.deep.equal([
                {
                    type: 'button',
                    event: 'press',
                },
            ]);
        });

        it('rounds the values to the decimals of their factor', () => {
            // temperature 25.06 °C, humidity 50.55 %
            const parsed = new BTHomeAdvertisement(Buffer.from('4002ca0903bf13', 'hex'));
            assertMultilevelSensor(parsed, 'temperature', 25.06);
            assertMultilevelSensor(parsed, 'humidity', 50.55);
        });

        it('reads the object IDs 0x55 and higher', () => {
            const parsed = new BTHomeAdvertisement(
                Buffer.from(
                    '40' +
                        '5587d61200' + // volume storage 1234.567 L
                        '57ec' + // temperature -20 °C (sint8)
                        '5823' + // temperature 12.25 °C (sint8 * 0.35)
                        '5b00ffffff' + // count -256 (sint32)
                        '5c9cffffff' + // power -1 W (sint32 * 0.01)
                        '5e1027' + // direction 100 °
                        '6401', // light level: twilight
                    'hex',
                ),
            );
            expect(parsed.unsupportedObjectId).to.be.undefined;
            parsed.multilevelSensors.should.deep.equal([
                { label: 'volume storage', value: 1234.567, unit: 'L' },
                { label: 'temperature', value: -20, unit: '°C' },
                { label: 'temperature', value: 12.25, unit: '°C' },
                { label: 'count', value: -256 },
                { label: 'power', value: -1, unit: 'W' },
                { label: 'direction', value: 100, unit: '°' },
                { label: 'light level', value: 1, states: { 0: 'dark', 1: 'twilight', 2: 'bright' } },
            ]);
        });

        it('keeps the values before an unsupported object ID', () => {
            // packet id 1, battery 100 %, temperature 25.06 °C, then the unknown ID 0xf9
            const parsed = new BTHomeAdvertisement(Buffer.from('40' + '0001' + '0164' + '02ca09' + 'f90102', 'hex'));
            parsed.packetId!.should.equal(1);
            parsed.unsupportedObjectId!.should.equal(0xf9);
            assertMultilevelSensor(parsed, 'battery', 100);
            assertMultilevelSensor(parsed, 'temperature', 25.06);
        });

        it('stops at a command (0x3b), whose length it does not know', () => {
            const parsed = new BTHomeAdvertisement(Buffer.from('4001643b020105', 'hex'));
            parsed.unsupportedObjectId!.should.equal(0x3b);
            parsed.multilevelSensors.should.deep.equal([{ label: 'battery', value: 100, unit: '%' }]);
        });

        it('skips the device information', () => {
            // temperature 25.06 °C, device type 1, firmware 6.1.0
            const parsed = new BTHomeAdvertisement(Buffer.from('4002ca09f00100f2000106', 'hex'));
            expect(parsed.unsupportedObjectId).to.be.undefined;
            parsed.multilevelSensors.should.deep.equal([{ label: 'temperature', value: 25.06, unit: '°C' }]);
        });

        it('reads hold_press and hold_release of a button', () => {
            const parsed = new BTHomeAdvertisement(Buffer.from('403a803a813a00', 'hex'));
            parsed.events.should.deep.equal([
                { type: 'button', event: 'hold_press' },
                { type: 'button', event: 'hold_release' },
                { type: 'button' },
            ]);
        });

        it('still refuses a packet whose last value is cut off', () => {
            expect(() => new BTHomeAdvertisement(Buffer.from('4002ca', 'hex'))).to.throw();
        });
    });
});
