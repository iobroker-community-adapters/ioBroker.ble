import type { PeripheralInfo } from './scanProcessInterface';

type Advertisement = PeripheralInfo['advertisement'];

/**
 * Parses the raw payload of a BLE advertisement (a sequence of AD structures, see Bluetooth Core
 * Specification Supplement, Part A) into the shape `noble` produces, so the plugins work the same for
 * advertisements that reach this adapter as bytes - see `gateway-advertisements.ts`.
 *
 * The payload may be the advertisement and the scan response concatenated. Malformed trailing data is
 * ignored, everything parsed up to that point is returned. Like noble, the last manufacturer data block
 * wins `manufacturerData` (all of several are in `manufacturerDataBlocks`) and both name types set `localName`.
 *
 * Taken over from ioBroker.ble2 (`src/lib/ad-parser.ts`, MIT), so a sender gets the same result from
 * both adapters.
 *
 * @param raw The AD structures as received
 */
export function parseAdvertisementData(raw: Buffer): Advertisement {
    const serviceUuids: string[] = [];
    const serviceData: { uuid: string; data: Buffer }[] = [];
    let localName: string | undefined;
    let txPowerLevel: number | undefined;
    const manufacturerBlocks: Buffer[] = [];

    let offset = 0;
    while (offset < raw.length) {
        const length = raw[offset];
        // A length of 0 marks the end of the significant part
        if (length === 0) {
            break;
        }
        // The structure must fit into the remaining data
        if (offset + 1 + length > raw.length) {
            break;
        }

        const type = raw[offset + 1];
        const data = raw.subarray(offset + 2, offset + 1 + length);
        offset += 1 + length;

        switch (type) {
            case 0x02: // Incomplete list of 16 bit service UUIDs
            case 0x03: // Complete list of 16 bit service UUIDs
                addUuids(serviceUuids, data, 2);
                break;
            case 0x04: // Incomplete list of 32 bit service UUIDs
            case 0x05: // Complete list of 32 bit service UUIDs
                addUuids(serviceUuids, data, 4);
                break;
            case 0x06: // Incomplete list of 128 bit service UUIDs
            case 0x07: // Complete list of 128 bit service UUIDs
                addUuids(serviceUuids, data, 16);
                break;

            case 0x08: // Shortened local name
            case 0x09: // Complete local name
                localName = data.toString('utf8');
                break;

            case 0x0a: // TX power level
                if (data.length >= 1) {
                    txPowerLevel = data.readInt8(0);
                }
                break;

            case 0x16: // Service data, 16 bit UUID
                addServiceData(serviceData, data, 2);
                break;
            case 0x20: // Service data, 32 bit UUID
                addServiceData(serviceData, data, 4);
                break;
            case 0x21: // Service data, 128 bit UUID
                addServiceData(serviceData, data, 16);
                break;

            case 0xff: // Manufacturer specific data
                // Copy, so the result does not keep the whole input alive
                manufacturerBlocks.push(Buffer.from(data));
                break;
        }
    }

    return {
        localName: localName as string,
        txPowerLevel: txPowerLevel as number,
        manufacturerData: manufacturerBlocks[manufacturerBlocks.length - 1],
        // e.g. a measurement followed by an iBeacon block: the plugins that need the others find them here
        ...(manufacturerBlocks.length > 1 ? { manufacturerDataBlocks: manufacturerBlocks } : {}),
        serviceData,
        serviceUuids,
        serviceSolicitationUuids: [],
    };
}

/**
 * UUIDs are transmitted in little endian, the string form is big endian, in lower case without dashes
 *
 * @param bytes The UUID as received
 */
function uuidToString(bytes: Buffer): string {
    return Buffer.from(bytes).reverse().toString('hex');
}

function addUuids(target: string[], data: Buffer, uuidLength: number): void {
    for (let i = 0; i + uuidLength <= data.length; i += uuidLength) {
        const uuid = uuidToString(data.subarray(i, i + uuidLength));
        if (!target.includes(uuid)) {
            target.push(uuid);
        }
    }
}

function addServiceData(target: { uuid: string; data: Buffer }[], data: Buffer, uuidLength: number): void {
    if (data.length < uuidLength) {
        return;
    }
    target.push({
        uuid: uuidToString(data.subarray(0, uuidLength)),
        data: Buffer.from(data.subarray(uuidLength)),
    });
}
