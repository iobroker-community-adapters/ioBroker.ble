"use strict";
var import_global = require("../lib/global");
var import_qingping_protocol = require("./lib/qingping_protocol");
var import_plugin = require("./plugin");
const SERVICE_UUID = "fdcd";
function parseAdvertisementEvent(data) {
  try {
    return new import_qingping_protocol.QingpingAdvertisement(data).event;
  } catch (e) {
    import_global.Global.adapter.log.debug(`qingping >> failed to parse data: ${e.message}`);
    return;
  }
}
const testValidity = 1e3 * 3600;
const testedPeripherals = /* @__PURE__ */ new Map();
const plugin = {
  name: "Qingping",
  description: "Handles Qingping temperature and humidity sensors",
  advertisedServices: [SERVICE_UUID],
  isHandling: (p) => {
    var _a, _b;
    if (!((_b = (_a = p.advertisement) == null ? void 0 : _a.serviceData) == null ? void 0 : _b.some((entry) => entry.uuid === SERVICE_UUID))) {
      return false;
    }
    const mac = p.address.toLowerCase();
    const cached = testedPeripherals.get(mac);
    if (cached && cached.timestamp >= Date.now() - testValidity) {
      return cached.result;
    }
    const data = (0, import_plugin.getServiceData)(p, SERVICE_UUID);
    const ret = data != void 0 && parseAdvertisementEvent(data) != void 0;
    testedPeripherals.set(mac, {
      timestamp: Date.now(),
      result: ret
    });
    return ret;
  },
  createContext: (peripheral) => {
    const data = (0, import_plugin.getServiceData)(peripheral, SERVICE_UUID);
    if (data == void 0) {
      return;
    }
    import_global.Global.adapter.log.debug(`qingping >> got data: ${data.toString("hex")}`);
    const event = parseAdvertisementEvent(data);
    if (event == void 0) {
      return;
    }
    return { event };
  },
  defineObjects: (context) => {
    if (context == void 0 || context.event == void 0) {
      return;
    }
    const deviceObject = {
      // no special definitions neccessary
      common: void 0,
      native: void 0
    };
    const stateObjects = [];
    const ret = {
      device: deviceObject,
      channels: void 0,
      states: stateObjects
    };
    const event = context.event;
    if (event.temperature !== void 0) {
      stateObjects.push({
        id: "temperature",
        common: {
          role: "value.temperature",
          name: "Temperature",
          type: "number",
          unit: "\xB0C",
          read: true,
          write: false
        },
        native: void 0
      });
    }
    if (event.humidity !== void 0) {
      stateObjects.push({
        id: "humidity",
        common: {
          role: "value.humidity",
          name: "Relative Humidity",
          type: "number",
          unit: "%rF",
          read: true,
          write: false
        },
        native: void 0
      });
    }
    if (event.battery !== void 0) {
      stateObjects.push({
        id: "battery",
        common: {
          role: "value.battery",
          name: "Battery",
          desc: "Battery status of the sensor",
          type: "number",
          unit: "%",
          read: true,
          write: false
        },
        native: void 0
      });
    }
    return ret;
  },
  getValues: (context) => {
    if (context == null || context.event == null) {
      return;
    }
    return { ...context.event };
  }
};
module.exports = plugin;
//# sourceMappingURL=qingping.js.map
