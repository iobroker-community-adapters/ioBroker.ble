import type { PeripheralInfo } from '../lib/scanProcessInterface';
import type { Plugin } from './plugin';

const companyId = 0xec88;
const iBeaconHeader = Buffer.from('4c000215', 'hex');

interface ThermometerReading {
    temperature?: number;
    humidity?: number;
    battery?: number;
}

/** Some scanners concatenate the EC88 block with the following Apple iBeacon block */
function isMeasurement(data: Buffer | undefined): data is Buffer {
    return (
        !!data &&
        (data.length === 8 || (data.length === 33 && data.subarray(8, 12).equals(iBeaconHeader))) &&
        data.readUInt16LE(0) === companyId
    );
}

function readThermometer(peripheral: PeripheralInfo): ThermometerReading | undefined {
    const { manufacturerData, manufacturerDataBlocks } = peripheral.advertisement ?? {};
    const data = (manufacturerDataBlocks ?? [manufacturerData]).find(isMeasurement);
    if (!data) {
        return;
    }

    const reading: ThermometerReading = {};
    const status = data[6];
    const battery = status & 0x7f;
    if (battery <= 100) {
        reading.battery = battery;
    }

    const packed = data.readUIntBE(3, 3);
    const magnitude = packed & 0x7fffff;
    const temperature = Math.floor(magnitude / 1000) / 10;
    if (!(status & 0x80) && temperature <= (packed & 0x800000 ? 40 : 100)) {
        reading.temperature = packed & 0x800000 ? -temperature : temperature;
        reading.humidity = (magnitude % 1000) / 10;
    }
    return Object.keys(reading).length ? reading : undefined;
}

/**
 * Whether this is the scan response of a Govee thermometer: it carries an Apple iBeacon block without values.
 * The plugin takes it, so that the default plugin does not store the iBeacon block for the thermometer.
 *
 * @param peripheral the peripheral
 */
function isScanResponse(peripheral: PeripheralInfo): boolean {
    const data = peripheral.advertisement?.manufacturerData;
    return (
        Buffer.isBuffer(data) &&
        data.length >= iBeaconHeader.length &&
        data.subarray(0, iBeaconHeader.length).equals(iBeaconHeader) &&
        (peripheral.advertisement.serviceUuids ?? []).some(uuid => {
            const normalized = String(uuid).replace(/-/g, '').toLowerCase();
            return normalized === 'ec88' || normalized === '0000ec8800001000800000805f9b34fb';
        })
    );
}

const stateDefinitions = {
    temperature: { name: 'Temperature', role: 'value.temperature', unit: '°C' },
    humidity: { name: 'Relative humidity', role: 'value.humidity', unit: '%' },
    battery: { name: 'Battery', role: 'value.battery', unit: '%' },
};

const plugin: Plugin<ThermometerReading> = {
    name: 'govee',
    description: 'Govee H5072 and H5075 thermometers',
    advertisedServices: ['ec88'],
    manufacturerIds: [companyId],
    // The scan response with the iBeacon block would replace the measurement
    separateScanResponses: true,
    isHandling: peripheral => readThermometer(peripheral) != null || isScanResponse(peripheral),
    createContext: readThermometer,
    defineObjects: reading =>
        reading && {
            device: {},
            channels: undefined,
            states: (Object.keys(reading) as (keyof ThermometerReading)[]).map(id => ({
                id,
                common: {
                    ...stateDefinitions[id],
                    type: 'number',
                    read: true,
                    write: false,
                },
            })),
        },
    getValues: reading => reading,
};

export default plugin;
