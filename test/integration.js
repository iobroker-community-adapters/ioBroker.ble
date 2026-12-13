// @ts-check

const path = require("path");
const { tests } = require("@iobroker/testing");
const adapterDir = path.join(__dirname, "..");

// Run tests
tests.integration(adapterDir, {
	allowedExitCodes: [11],

	defineAdditionalTests({ describe, it, suite }) {
		const ENV = { TESTING: "true" };

		suite("Test sendTo", (getHarness) => {
			it("Should work", function () {
				this.timeout(60000);
				return /** @type {Promise<void>} */ (
					new Promise((resolve) => {
						const harness = getHarness();
						harness.startAdapterAndWait(false, ENV).then(() => {
							setTimeout(() => {
								harness.sendTo(
									"ble.0",
									"test",
									"message",
									(resp) => {
										console.dir(resp);
										resolve();
									},
								);
							}, 2500);
						});
					})
				);
			});
		});

		suite("Advertisements delivered via sendTo (gateway:advertisements)", (getHarness) => {
			/** @param {number} ms */
			const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
			/**
			 * @param {any} harness
			 * @param {unknown} message
			 * @returns {Promise<any>}
			 */
			const deliver = (harness, message) =>
				new Promise((resolve) =>
					harness.sendTo("ble.0", "gateway:advertisements", message, resolve),
				);
			/** BTHome v2: flags, service data fcd2 with temperature 25.06 °C and humidity 50.55 % */
			const BTHOME = Buffer.from("0201060a16d2fc4002ca0903bf13", "hex").toString("base64");

			it("creates the device and its values like a scanned one", async function () {
				this.timeout(60000);
				const harness = getHarness();
				// The text field: the harness merges the config with extend(), which does not take arrays
				await harness.changeAdapterConfig("ble", { native: { plugins: "bthome" } });
				await harness.startAdapterAndWait(false, ENV);
				await wait(2000);
				await harness.states.setStateAsync("ble.0.options.allowNewDevices", { val: true, ack: false });
				await wait(500);

				const answer = await deliver(harness, {
					gatewayId: "kitchen-tablet",
					items: [
						{ address: "A4:C1:38:12:34:56", rssi: -61, data: BTHOME },
						{ address: "not a mac", rssi: -61, data: BTHOME },
					],
				});
				if (answer?.error !== null || answer.result.accepted !== 1 || answer.result.rejected !== 1) {
					throw new Error(`unexpected answer ${JSON.stringify(answer)}`);
				}

				await wait(2000);
				const temperature = await harness.states.getStateAsync("ble.0.a4:c1:38:12:34:56.temperature");
				if (!temperature || Math.abs(temperature.val - 25.06) > 0.001) {
					throw new Error(`temperature is ${JSON.stringify(temperature)}`);
				}
				const rssi = await harness.states.getStateAsync("ble.0.a4:c1:38:12:34:56.rssi");
				if (!rssi || rssi.val !== -61) {
					throw new Error(`rssi is ${JSON.stringify(rssi)}`);
				}
			});

			it("refuses a message it cannot read", async function () {
				this.timeout(60000);
				const harness = getHarness();
				// The tests of a suite share the instance
				if (!harness.isAdapterRunning()) {
					await harness.startAdapterAndWait(false, ENV);
					await wait(2000);
				}
				const answer = await deliver(harness, { gatewayId: "with space", items: [] });
				if (answer?.error?.code !== "INVALID_PAYLOAD") {
					throw new Error(`unexpected answer ${JSON.stringify(answer)}`);
				}
			});
		});
	},
});
