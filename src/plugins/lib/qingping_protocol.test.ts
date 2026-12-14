import { expect } from 'chai';
import { QingpingAdvertisement } from './qingping_protocol';

// header of a real Qingping temperature/humidity sensor: frame control, device type, MAC (reversed)
const HEADER = '08108b8182342d58';
// temperature 22.8 °C, humidity 44.0 %
const TEMP_HUM = '0104e400b801';
// battery 77 %
const BATTERY = '02014d';

function frame(...parts: string[]): Buffer {
    return Buffer.from(parts.join(''), 'hex');
}

describe('QingpingAdvertisement => ', () => {
    it('parses a frame of a temperature and humidity sensor', () => {
        const adv = new QingpingAdvertisement(frame(HEADER, TEMP_HUM, BATTERY));
        expect(adv.macAddress).to.equal('58:2d:34:82:81:8b');
        expect(adv.event).to.deep.equal({ temperature: 22.8, humidity: 44, battery: 77 });
    });

    it('parses negative temperatures and values of 0', () => {
        // -5.3 °C, 0 % humidity, 0 % battery
        const adv = new QingpingAdvertisement(frame(HEADER, '0104cbff0000', '020100'));
        expect(adv.event).to.deep.equal({ temperature: -5.3, humidity: 0, battery: 0 });
    });

    it('parses a frame without battery record', () => {
        const adv = new QingpingAdvertisement(frame(HEADER, TEMP_HUM));
        expect(adv.event).to.deep.equal({ temperature: 22.8, humidity: 44 });
    });

    it('skips records it does not know', () => {
        // e.g. an air monitor with an additional PM2.5/PM10 record
        const adv = new QingpingAdvertisement(frame(HEADER, TEMP_HUM, '120412003400', BATTERY));
        expect(adv.event).to.deep.equal({ temperature: 22.8, humidity: 44, battery: 77 });
    });

    it('does not change the received buffer', () => {
        const data = frame(HEADER, TEMP_HUM, BATTERY);
        const copy = Buffer.from(data);
        new QingpingAdvertisement(data);
        expect(data.equals(copy)).to.be.true;
    });

    it('throws for frames that are too short', () => {
        expect(() => new QingpingAdvertisement(Buffer.alloc(9))).to.throw();
    });

    it('throws for frames of other devices without temperature and humidity', () => {
        // e.g. a motion sensor: motion record and battery
        expect(() => new QingpingAdvertisement(frame(HEADER, '080101', BATTERY))).to.throw(/no temperature/);
    });

    it('throws when the temperature/humidity record has the wrong length', () => {
        expect(() => new QingpingAdvertisement(frame(HEADER, '0102e400', BATTERY))).to.throw(/4 bytes/);
    });

    it('throws when the battery record has the wrong length', () => {
        expect(() => new QingpingAdvertisement(frame(HEADER, TEMP_HUM, '02024d00'))).to.throw(/1 byte/);
    });

    it('throws when a record is longer than the frame', () => {
        expect(() => new QingpingAdvertisement(frame(HEADER, '0104e400'))).to.throw(/longer than the frame/);
    });

    it('throws for frames of other protocols', () => {
        // a Xiaomi MiBeacon frame
        expect(() => new QingpingAdvertisement(frame('71205b04d4281061c8593f090610023002'))).to.throw();
    });
});
