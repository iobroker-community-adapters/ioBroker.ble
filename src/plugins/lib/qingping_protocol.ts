/*
 * Qingping advertisements (service data fdcd):
 *   byte 0     frame control
 *   byte 1     device type
 *   bytes 2-7  MAC address, reversed
 *   bytes 8-   TLV records: type (1 byte), length (1 byte), value (length bytes)
 *
 * The same service data is used by other Qingping devices (air monitors, motion and door sensors),
 * which send other records. Only the records of the temperature and humidity sensors are read.
 */

/** Record type of temperature (int16 LE, 0.1 °C) and humidity (uint16 LE, 0.1 %) */
const RECORD_TEMPERATURE_HUMIDITY = 0x01;
/** Record type of the battery level (uint8, %) */
const RECORD_BATTERY = 0x02;

const HEADER_LENGTH = 8;

export interface QingpingEvent {
    temperature: number;
    humidity: number;
    battery?: number;
}

interface QingpingRecord {
    type: number;
    value: Buffer;
}

function parseRecords(data: Buffer): QingpingRecord[] {
    const records: QingpingRecord[] = [];
    let offset = HEADER_LENGTH;
    while (offset < data.length) {
        if (offset + 2 > data.length) {
            throw new Error(`Incomplete record header at offset ${offset}`);
        }
        const type = data[offset];
        const length = data[offset + 1];
        const start = offset + 2;
        if (start + length > data.length) {
            throw new Error(`Record 0x${type.toString(16)} at offset ${offset} is longer than the frame`);
        }
        records.push({ type, value: data.subarray(start, start + length) });
        offset = start + length;
    }
    return records;
}

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

export class QingpingAdvertisement {
    public constructor(data: Buffer) {
        if (!data || data.length < HEADER_LENGTH + 2) {
            throw new Error('A Qingping advertisement frame must contain a header and at least one record');
        }

        // copy the bytes, so reversing them does not change the original buffer
        this._macAddress = Array.from(Buffer.from(data.subarray(2, HEADER_LENGTH)).reverse())
            .map(byte => byte.toString(16).padStart(2, '0'))
            .join(':');

        let temperature: number | undefined;
        let humidity: number | undefined;
        let battery: number | undefined;
        for (const { type, value } of parseRecords(data)) {
            if (type === RECORD_TEMPERATURE_HUMIDITY) {
                if (value.length !== 4) {
                    throw new Error(`Temperature/humidity record must be 4 bytes long, got ${value.length}`);
                }
                temperature = round1(value.readInt16LE(0) * 0.1);
                humidity = round1(value.readUInt16LE(2) * 0.1);
            } else if (type === RECORD_BATTERY) {
                if (value.length !== 1) {
                    throw new Error(`Battery record must be 1 byte long, got ${value.length}`);
                }
                battery = value.readUInt8(0);
            }
            // other records (e.g. of air monitors, motion or door sensors) are not supported
        }

        if (temperature === undefined || humidity === undefined) {
            throw new Error('The frame contains no temperature/humidity record');
        }

        this._event = battery === undefined ? { temperature, humidity } : { temperature, humidity, battery };
    }

    private readonly _event: QingpingEvent;
    public get event(): QingpingEvent {
        return this._event;
    }

    private readonly _macAddress: string;
    public get macAddress(): string {
        return this._macAddress;
    }
}
