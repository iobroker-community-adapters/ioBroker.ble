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
var eddystone_exports = {};
__export(eddystone_exports, {
  default: () => eddystone_default
});
module.exports = __toCommonJS(eddystone_exports);
var import_plugin = require("./plugin");
const urlSchemes = ["http://www.", "https://www.", "http://", "https://"];
const urlExpansions = [
  ".com/",
  ".org/",
  ".edu/",
  ".net/",
  ".info/",
  ".biz/",
  ".gov/",
  ".com",
  ".org",
  ".edu",
  ".net",
  ".info",
  ".biz",
  ".gov"
];
const stateDefinitions = {
  namespace: { name: "Beacon namespace", type: "string", role: "text" },
  instance: { name: "Beacon instance", type: "string", role: "text" },
  url: { name: "Beacon URL", type: "string", role: "text" },
  ephemeralId: { name: "Ephemeral identifier", type: "string", role: "text" },
  txPower: {
    name: "Calibrated transmit power",
    type: "number",
    role: "value",
    unit: "dBm"
  },
  batteryVoltage: {
    name: "Battery voltage",
    type: "number",
    role: "value.voltage",
    unit: "mV"
  },
  temperature: {
    name: "Temperature",
    type: "number",
    role: "value.temperature",
    unit: "\xB0C"
  },
  advertisementCount: {
    name: "Advertisements since power-on",
    type: "number",
    role: "value"
  },
  uptime: {
    name: "Time since power-on",
    type: "number",
    role: "value",
    unit: "s"
  }
};
function decodeUrl(data) {
  const scheme = urlSchemes[data[2]];
  if (scheme == null || data.length < 4 || data.length > 20) {
    return;
  }
  let url = scheme;
  for (const byte of data.subarray(3)) {
    const expansion = urlExpansions[byte];
    if (expansion != null) {
      url += expansion;
    } else if (byte >= 33 && byte <= 126) {
      url += String.fromCharCode(byte);
    } else {
      return;
    }
  }
  return { url, txPower: data.readInt8(1) };
}
function decodeFrame(peripheral) {
  const data = (0, import_plugin.getServiceData)(peripheral, "feaa");
  if (!data) {
    return;
  }
  switch (data[0]) {
    case 0:
      if (data.length === 18 || data.length === 20) {
        return {
          namespace: data.subarray(2, 12).toString("hex"),
          instance: data.subarray(12, 18).toString("hex"),
          txPower: data.readInt8(1)
        };
      }
      return;
    case 16:
      return decodeUrl(data);
    case 32:
      if (data.length === 14 && data[1] === 0) {
        const voltage = data.readUInt16BE(2);
        const temperature = data.readInt16BE(4);
        return {
          batteryVoltage: voltage === 0 ? null : voltage,
          temperature: temperature === -32768 ? null : temperature / 256,
          advertisementCount: data.readUInt32BE(6),
          uptime: data.readUInt32BE(10) / 10
        };
      }
      return;
    case 48:
      if (data.length === 10) {
        return {
          ephemeralId: data.subarray(2).toString("hex"),
          txPower: data.readInt8(1)
        };
      }
  }
}
const plugin = {
  name: "eddystone",
  description: "Eddystone beacons",
  advertisedServices: ["feaa"],
  isHandling: (peripheral) => decodeFrame(peripheral) != null,
  createContext: decodeFrame,
  defineObjects: (context) => ({
    device: { common: { name: "Eddystone beacon" } },
    channels: void 0,
    states: Object.keys(context).map((id) => ({
      id,
      common: { ...stateDefinitions[id], read: true, write: false }
    }))
  }),
  getValues: (context) => context
};
var eddystone_default = plugin;
//# sourceMappingURL=eddystone.js.map
