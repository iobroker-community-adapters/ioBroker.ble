/** noble-Treiber-Instanz */
import type { Noble, Peripheral } from '@stoprocent/noble';
import { createServer, type AddressInfo, type Server, type Socket } from 'net';
import { pick } from './lib/misc';
import { matchesServices } from './lib/nearby';
import { ScanCycle } from './lib/scan-cycle';
import { ScanExitCodes, type InboundMessage, type PeripheralInfo, type ScanMessage } from './lib/scanProcessInterface';
import yargs from 'yargs';

/** Define command line arguments */
// Since yargs 18 the module exports the factory instead of a ready instance
const argv = yargs(process.argv.slice(2))
    .env('IOB_BLE')
    .strict()
    .usage('ioBroker.ble scanner process\n\nUsage: $0 [options]')
    .options({
        hciDevice: {
            alias: '-d',
            type: 'number',
            desc: 'Index of the HCI device to use for scanning',
            default: 0,
        },
        services: {
            alias: '-s',
            type: 'string',
            array: true,
            desc: 'Which BLE services to scan for',
            default: [],
        },
        manufacturerIds: {
            type: 'number',
            array: true,
            desc: 'Company identifiers of manufacturer data to scan for in addition to the services',
            default: [],
        },
        separateScanResponses: {
            type: 'boolean',
            desc: 'Report advertisements and scan responses separately instead of merging them',
            default: false,
        },
        scanInterval: {
            type: 'number',
            desc: 'Seconds from one scan window to the next, 0 to scan all the time',
            default: 0,
        },
        scanDuration: {
            type: 'number',
            desc: 'Seconds to scan in each interval',
            default: 30,
        },
        listenInterface: {
            alias: '-i',
            type: 'string',
            desc: 'If not spawned as a child process, the interface to listen for TCP connections. Default: all interfaces.',
        },
        listenPort: {
            alias: '-p',
            type: 'number',
            desc: 'If not spawned as a child process, the port to listen on.',
            default: 8734,
        },
    })
    .parseSync();

let noble: Noble;
let server: Server | undefined;
/** The services to scan for. Changed by the adapter with a setServices message, empty scans for all devices */
let scanServices: string[] = argv.services;
/** Company identifiers of manufacturer data to receive as well. noble cannot filter them, see scanFilter() */
let scanManufacturerIds: number[] = argv.manufacturerIds;
const clients: Set<Socket> = new Set();

function sendAsync(message: ScanMessage, sendHandle?: any, swallowErrors: boolean = true): Promise<void> {
    if (process.send) {
        return new Promise((resolve, reject) => {
            process.send!(message, sendHandle, undefined, err => {
                if (err && !swallowErrors) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    }
    const promises = [...clients].map(client => {
        return new Promise<void>((resolve, reject) => {
            client.write(`${JSON.stringify(message)}\n`, err => {
                if (err && !swallowErrors) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    });
    return Promise.all(promises).then(() => undefined);
}

// @ts-expect-error We need this to serialize and deserialize Error objects
Error.prototype.toJSON = function (this: Error) {
    const ret: Record<string, any> = {
        type: 'Error',
        name: this.name,
        message: this.message,
        stack: this.stack,
    };
    // Add any custom properties such as .code in file-system errors
    for (const key of Object.keys(this) as (keyof Error)[]) {
        if (!ret[key]) {
            ret[key] = this[key];
        }
    }
    return ret;
};

process.on('uncaughtException', error => {
    // Delegate the error to the parent process and let it decide whether to shut down the scanning process
    void sendAsync({ type: 'error', error });
});
process.on('unhandledRejection', error => {
    // Delegate the error to the parent process and let it decide whether to shut down the scanning process
    void sendAsync({
        type: 'error',
        error:
            // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
            error instanceof Error ? error : new Error(`${error}`),
    });
});

// This will be called when an IPC channel exists
process.on('message', msg => {
    handleMessage(msg as InboundMessage);
});

function handleMessage(msg: InboundMessage): void {
    switch (msg.type) {
        case 'startScanning':
            void startScanning();
            break;
        case 'stopScanning':
            stopScanning();
            break;
        case 'setServices':
            if (typeof msg.separateScanResponses === 'boolean') {
                setSeparateScanResponses(msg.separateScanResponses);
            }
            void setServices(
                Array.isArray(msg.services) ? msg.services.map(String) : [],
                Array.isArray(msg.manufacturerIds) ? msg.manufacturerIds.map(Number) : [],
            );
            break;
    }
}

function serializePeripheral(peripheral: Peripheral): PeripheralInfo {
    return pick(peripheral, [
        'id',
        'uuid',
        'address',
        'addressType',
        'connectable',
        'advertisement',
        'rssi',
        'services',
        'state',
    ]);
}

function onDiscover(peripheral?: Peripheral): void {
    if (peripheral == undefined) {
        return;
    }
    // noble was started without a filter to let manufacturer data through, so apply it here
    if (
        scanManufacturerIds.length > 0 &&
        !matchesServices(serializePeripheral(peripheral), scanServices, scanManufacturerIds)
    ) {
        return;
    }
    void sendAsync({
        type: 'discover',
        peripheral: serializePeripheral(peripheral),
    });
}

let isScanning = false;
async function startScanning(): Promise<void> {
    if (isScanning) {
        return;
    }
    await sendAsync({ type: 'connected' });
    await sendAsync({
        type: 'log',
        message: scanServices.length
            ? `starting scan for services ${JSON.stringify(scanServices)}`
            : 'starting scan for all devices',
    });
    // We must allow duplicates in order to support
    noble.on('discover', onDiscover);
    await noble.startScanningAsync(scanFilter(), true);
    isScanning = true;
    scanCycle.start();
}

/** Stops or continues the radio between two scan windows. For the adapter the scan goes on. */
async function setRadio(on: boolean): Promise<void> {
    try {
        if (on) {
            await noble.startScanningAsync(scanFilter(), true);
        } else {
            await noble.stopScanningAsync();
        }
    } catch (error: any) {
        await sendAsync({ type: 'error', error });
    }
}

const scanCycle = new ScanCycle(
    argv.scanInterval * 1000,
    argv.scanDuration * 1000,
    () => void setRadio(false),
    () => void setRadio(true),
);

/**
 * The service filter for noble. Its filter drops advertisements that carry manufacturer data only, so the
 * scan runs unfiltered when manufacturer data is wanted, and onDiscover applies the filter.
 */
function scanFilter(): string[] {
    return scanManufacturerIds.length > 0 ? [] : scanServices;
}

/** Scans for other services. noble takes a new filter only when the scan starts, so a running scan is restarted */
async function setServices(services: string[], manufacturerIds: number[]): Promise<void> {
    if (
        JSON.stringify(services) === JSON.stringify(scanServices) &&
        JSON.stringify(manufacturerIds) === JSON.stringify(scanManufacturerIds)
    ) {
        return;
    }
    scanServices = services;
    scanManufacturerIds = manufacturerIds;
    // a paused scan takes the new filter when it continues
    if (!isScanning || scanCycle.paused) {
        return;
    }
    try {
        await noble.stopScanningAsync();
        await noble.startScanningAsync(scanFilter(), true);
        await sendAsync({
            type: 'log',
            level: 'debug',
            message: scanServices.length
                ? `scanning for services ${JSON.stringify(scanServices)} now`
                : 'scanning for all devices now',
        });
    } catch (error: any) {
        await sendAsync({ type: 'error', error });
    }
}

function stopScanning(): void {
    if (!isScanning) {
        return;
    }
    scanCycle.stop();
    noble.removeAllListeners('discover');
    void sendAsync({
        type: 'log',
        message: `stopping scan`,
    });
    noble.stopScanning();
    void sendAsync({ type: 'disconnected' });
    isScanning = false;
}

function maybeStartServer(): Promise<void> {
    // This is a child process, we have an IPC channel
    if (process.send) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        // Start a TCP server, listen for connections, and forward them to the serial port
        server = createServer(socket => {
            console.log('Client connected');
            clients.add(socket);

            // The adapter sends commands too (e.g. the services to scan for), one JSON object per line
            let receiveBuffer = '';
            socket.on('data', data => {
                receiveBuffer += data.toString();
                let newlineIndex: number;
                while ((newlineIndex = receiveBuffer.indexOf('\n')) > -1) {
                    const line = receiveBuffer.slice(0, newlineIndex);
                    receiveBuffer = receiveBuffer.slice(newlineIndex + 1);
                    try {
                        handleMessage(JSON.parse(line) as InboundMessage);
                    } catch {
                        console.error(`Invalid command from the client: ${line}`);
                    }
                }
            });

            // when the connection is closed, unpipe the streams
            socket.on('close', () => {
                console.log('Client disconnected');
                clients.delete(socket);
            });
        });

        // Do not allow more than one client to connect
        server.maxConnections = 1;

        server.on('error', err => {
            if ((err as any).code === 'EADDRINUSE') {
                reject(err);
            }
        });
        server.listen(
            {
                host: argv.listenInterface,
                port: argv.listenPort,
            },
            () => {
                const address: AddressInfo = server!.address() as any;
                console.log(`Server listening on tcp://${address.address}:${address.port}`);
                resolve();
            },
        );
    });
}

/** The value of NOBLE_REPORT_ALL_HCI_EVENTS the process was started with, e.g. set by the user */
const reportAllHciEventsOfEnvironment = process.env.NOBLE_REPORT_ALL_HCI_EVENTS;

/**
 * noble merges an advertisement with its scan response and reports them together. The manufacturer data of the
 * scan response replaces the one of the advertisement then (e.g. an iBeacon block replacing the measurement of a
 * Govee thermometer). With NOBLE_REPORT_ALL_HCI_EVENTS, which the HCI driver reads for every report, both are
 * reported separately.
 *
 * @param on whether a plugin needs the reports separately
 */
function setSeparateScanResponses(on: boolean): void {
    if (on) {
        process.env.NOBLE_REPORT_ALL_HCI_EVENTS = '1';
    } else if (reportAllHciEventsOfEnvironment === undefined) {
        delete process.env.NOBLE_REPORT_ALL_HCI_EVENTS;
    } else {
        process.env.NOBLE_REPORT_ALL_HCI_EVENTS = reportAllHciEventsOfEnvironment;
    }
}

async function loadNoble(): Promise<void> {
    // load noble driver with the correct device selected
    process.env.NOBLE_HCI_DEVICE_ID = argv.hciDevice.toString();
    setSeparateScanResponses(argv.separateScanResponses);
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        noble = require('@stoprocent/noble');
        if (typeof noble.on !== 'function') {
            // The following commit broke the default exported instance of noble:
            // https://github.com/stoprocent/noble/commit/b67eea246f719947fc45b1b52b856e61637a8a8e
            noble = (noble as any)({ extended: false });
        }
    } catch (error: any) {
        await sendAsync({ type: 'fatal', error });
        process.exit(ScanExitCodes.RequireNobleFailed);
    }
}

function main(): void {
    // prepare scanning for beacons
    noble.on('stateChange', state => {
        switch (state) {
            case 'poweredOn':
                void startScanning();
                break;
            case 'poweredOff':
                stopScanning();
                break;
        }
        console.log(`driver state is ${state}`);
        void sendAsync({ type: 'driverState', driverState: state });
    });
    if (noble.state === 'poweredOn') {
        void startScanning();
    }
    void sendAsync({ type: 'driverState', driverState: noble.state });
}

void (async () => {
    await loadNoble();
    await maybeStartServer();
    if (server) {
        // wait for connection
        server.once('connection', () => {
            main();
        });
    } else {
        // child process, start scanning immediately
        main();
    }
})();
