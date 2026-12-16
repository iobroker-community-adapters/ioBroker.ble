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
var mi_scale_exports = {};
__export(mi_scale_exports, {
  default: () => mi_scale_default
});
module.exports = __toCommonJS(mi_scale_exports);
var import_plugin = require("./plugin");
function readScale(peripheral) {
  const v2 = (0, import_plugin.getServiceData)(peripheral, "181b");
  const v1 = (0, import_plugin.getServiceData)(peripheral, "181d");
  let rawWeight;
  let flags;
  let pounds;
  let jin;
  if ((v2 == null ? void 0 : v2.length) === 13) {
    rawWeight = v2.readUInt16LE(11);
    flags = v2[1];
    pounds = (v2[0] & 1) !== 0;
    jin = (flags & 64) !== 0;
  } else if ((v1 == null ? void 0 : v1.length) === 10) {
    rawWeight = v1.readUInt16LE(1);
    flags = v1[0];
    pounds = (flags & 1) !== 0;
    jin = (flags & 16) !== 0;
  } else {
    return;
  }
  const removed = (flags & 128) !== 0;
  const kilograms = rawWeight / (pounds || jin ? 100 : 200) * (pounds ? 0.45359237 : jin ? 0.5 : 1);
  return {
    weight: removed ? 0 : Math.round(kilograms * 1e3) / 1e3,
    stabilized: !removed && rawWeight > 0 && (flags & 32) !== 0
  };
}
const plugin = {
  name: "mi-scale",
  description: "Xiaomi Mi Scale V1 and V2",
  advertisedServices: ["181d", "181b"],
  isHandling: (peripheral) => readScale(peripheral) != null,
  createContext: readScale,
  defineObjects: () => ({
    device: { common: { name: "Xiaomi Mi Scale" } },
    channels: void 0,
    states: [
      {
        id: "weight",
        common: {
          name: "Weight",
          type: "number",
          role: "value",
          unit: "kg",
          read: true,
          write: false
        }
      },
      {
        id: "stabilized",
        common: {
          name: "Weight stabilized",
          type: "boolean",
          role: "indicator",
          read: true,
          write: false
        }
      }
    ]
  }),
  getValues: (context) => context
};
var mi_scale_default = plugin;
//# sourceMappingURL=mi-scale.js.map
