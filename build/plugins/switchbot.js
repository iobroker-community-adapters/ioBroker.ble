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
var switchbot_exports = {};
__export(switchbot_exports, {
  default: () => switchbot_default
});
module.exports = __toCommonJS(switchbot_exports);
var import_plugin = require("./plugin");
const serviceIds = ["fd3d", "0d00"];
const meterTypes = /* @__PURE__ */ new Set(["t", "i", "w", "4", "5"]);
const switchBotCompanyId = 2409;
function readMeter(peripheral) {
  var _a;
  const service = (_a = (0, import_plugin.getServiceData)(peripheral, "fd3d")) != null ? _a : (0, import_plugin.getServiceData)(peripheral, "0d00");
  if (!service || service.length < 3 || !meterTypes.has(String.fromCharCode(service[0] & 127).toLowerCase())) {
    return;
  }
  const reading = {};
  const battery = service[2] & 127;
  if (battery <= 100) {
    reading.battery = battery;
  }
  const manufacturer = peripheral.advertisement.manufacturerData;
  const data = manufacturer && manufacturer.length >= 13 && manufacturer.readUInt16LE(0) === switchBotCompanyId ? manufacturer.subarray(10, 13) : service.subarray(3, 6);
  if (data.length === 3) {
    const tenths = data[0] & 15;
    const humidity = data[2] & 127;
    if (tenths <= 9 && humidity <= 100) {
      const degrees = (data[1] & 127) + tenths / 10;
      reading.temperature = (data[1] & 128) !== 0 ? degrees : -degrees;
      reading.humidity = humidity;
    }
  }
  return Object.keys(reading).length ? reading : void 0;
}
const stateDefinitions = {
  temperature: { name: "Temperature", role: "value.temperature", unit: "\xB0C" },
  humidity: { name: "Relative humidity", role: "value.humidity", unit: "%" },
  battery: { name: "Battery", role: "value.battery", unit: "%" }
};
const plugin = {
  name: "switchbot",
  description: "SwitchBot Meter family",
  advertisedServices: serviceIds,
  isHandling: (peripheral) => readMeter(peripheral) != null,
  createContext: readMeter,
  defineObjects: (context) => ({
    device: { common: { name: "SwitchBot Meter" } },
    channels: void 0,
    states: Object.keys(context).map((id) => ({
      id,
      common: {
        ...stateDefinitions[id],
        type: "number",
        read: true,
        write: false
      }
    }))
  }),
  getValues: (context) => context
};
var switchbot_default = plugin;
//# sourceMappingURL=switchbot.js.map
