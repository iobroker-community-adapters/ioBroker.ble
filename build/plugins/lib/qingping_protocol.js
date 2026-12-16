"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var qingping_protocol_exports = {};
__export(qingping_protocol_exports, {
  QingpingAdvertisement: () => QingpingAdvertisement
});
module.exports = __toCommonJS(qingping_protocol_exports);
const RECORD_TEMPERATURE_HUMIDITY = 1;
const RECORD_BATTERY = 2;
const HEADER_LENGTH = 8;
function parseRecords(data) {
  const records = [];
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
function round1(value) {
  return Math.round(value * 10) / 10;
}
class QingpingAdvertisement {
  constructor(data) {
    if (!data || data.length < HEADER_LENGTH + 2) {
      throw new Error("A Qingping advertisement frame must contain a header and at least one record");
    }
    this._macAddress = Array.from(Buffer.from(data.subarray(2, HEADER_LENGTH)).reverse()).map((byte) => byte.toString(16).padStart(2, "0")).join(":");
    let temperature;
    let humidity;
    let battery;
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
    }
    if (temperature === void 0 || humidity === void 0) {
      throw new Error("The frame contains no temperature/humidity record");
    }
    this._event = battery === void 0 ? { temperature, humidity } : { temperature, humidity, battery };
  }
  _event;
  get event() {
    return this._event;
  }
  _macAddress;
  get macAddress() {
    return this._macAddress;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  QingpingAdvertisement
});
//# sourceMappingURL=qingping_protocol.js.map
