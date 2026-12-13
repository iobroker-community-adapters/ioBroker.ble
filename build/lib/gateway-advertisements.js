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
var gateway_advertisements_exports = {};
__export(gateway_advertisements_exports, {
  GATEWAY_ADVERTISEMENTS: () => GATEWAY_ADVERTISEMENTS,
  MAX_ADVERTISEMENTS_PER_MESSAGE: () => MAX_ADVERTISEMENTS_PER_MESSAGE,
  PushedGateways: () => PushedGateways,
  decodeBase64: () => decodeBase64,
  normalizeAddress: () => normalizeAddress,
  parseGatewayAdvertisements: () => parseGatewayAdvertisements
});
module.exports = __toCommonJS(gateway_advertisements_exports);
var import_ad_parser = require("./ad-parser");
const GATEWAY_ADVERTISEMENTS = "gateway:advertisements";
const MAX_ADVERTISEMENTS_PER_MESSAGE = 500;
const MAX_DATA_LENGTH = 1650;
const GATEWAY_ID_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;
const MAC_REGEX = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
const BASE64_REGEX = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
function invalid(message) {
  return { error: { code: "INVALID_PAYLOAD", message } };
}
function normalizeAddress(address) {
  if (typeof address !== "string") {
    return void 0;
  }
  let ret = address.trim().toLowerCase().replace(/-/g, ":");
  if (/^[0-9a-f]{12}$/.test(ret)) {
    ret = ret.match(/.{2}/g).join(":");
  }
  return MAC_REGEX.test(ret) ? ret : void 0;
}
function decodeBase64(value) {
  if (typeof value !== "string" || !BASE64_REGEX.test(value)) {
    return void 0;
  }
  return Buffer.from(value, "base64");
}
function parseGatewayAdvertisements(sender, payload) {
  if (payload == null || typeof payload !== "object") {
    return invalid("The message must be an object");
  }
  const { gatewayId, items } = payload;
  if (typeof gatewayId !== "string" || !GATEWAY_ID_REGEX.test(gatewayId)) {
    return invalid('"gatewayId" must consist of 1 to 64 letters, digits, "_", "-" or "."');
  }
  if (!Array.isArray(items)) {
    return invalid('"items" must be an array');
  }
  if (items.length > MAX_ADVERTISEMENTS_PER_MESSAGE) {
    return invalid(`"items" must not contain more than ${MAX_ADVERTISEMENTS_PER_MESSAGE} advertisements`);
  }
  const peripherals = [];
  let rejected = 0;
  for (const item of items) {
    const peripheral = parseItem(item);
    if (peripheral) {
      peripherals.push(peripheral);
    } else {
      rejected++;
    }
  }
  return { gatewayId: `${sender || "unknown"}:${gatewayId}`, peripherals, rejected };
}
function parseItem(item) {
  if (item == null || typeof item !== "object") {
    return void 0;
  }
  const { address, addressType, rssi, data, connectable } = item;
  const normalized = normalizeAddress(address);
  if (!normalized || typeof rssi !== "number" || !Number.isFinite(rssi)) {
    return void 0;
  }
  const payload = typeof data === "string" && data.length <= Math.ceil(MAX_DATA_LENGTH / 3) * 4 ? decodeBase64(data) : void 0;
  if (!payload) {
    return void 0;
  }
  const id = normalized.replace(/:/g, "");
  return {
    id,
    uuid: id,
    address: normalized,
    addressType: addressType === "public" || addressType === "random" ? addressType : "unknown",
    connectable: connectable === true,
    advertisement: (0, import_ad_parser.parseAdvertisementData)(payload),
    rssi,
    services: [],
    state: "disconnected"
  };
}
class PushedGateways {
  constructor(quietMs = 5 * 60 * 1e3) {
    this.quietMs = quietMs;
  }
  lastSeen = /* @__PURE__ */ new Map();
  quiet = /* @__PURE__ */ new Set();
  /**
   * Records a delivery
   *
   * @param gatewayId the full id of the gateway
   * @param now the time of the delivery
   * @returns whether the gateway is new or was quiet until now - worth a line in the log
   */
  seen(gatewayId, now = Date.now()) {
    const fresh = !this.lastSeen.has(gatewayId) || this.quiet.has(gatewayId);
    this.lastSeen.set(gatewayId, now);
    this.quiet.delete(gatewayId);
    return fresh;
  }
  /**
   * Whether any gateway delivered recently
   *
   * @param now the current time
   */
  active(now = Date.now()) {
    for (const [id, at] of this.lastSeen) {
      if (!this.quiet.has(id) && now - at < this.quietMs) {
        return true;
      }
    }
    return false;
  }
  /**
   * The gateways that went quiet since the last call
   *
   * @param now the current time
   */
  sweep(now = Date.now()) {
    const gone = [];
    for (const [id, at] of this.lastSeen) {
      if (!this.quiet.has(id) && now - at >= this.quietMs) {
        this.quiet.add(id);
        gone.push(id);
      }
    }
    return gone;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GATEWAY_ADVERTISEMENTS,
  MAX_ADVERTISEMENTS_PER_MESSAGE,
  PushedGateways,
  decodeBase64,
  normalizeAddress,
  parseGatewayAdvertisements
});
//# sourceMappingURL=gateway-advertisements.js.map
