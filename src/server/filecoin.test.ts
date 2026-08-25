import { describe, expect, it } from "vitest";
import { createReadOnlySynapse } from "./filecoin.js";

describe("Synapse transport", () => {
  it("uses the custom transport required by an address-only account", () => {
    const synapse = createReadOnlySynapse("0x0000000000000000000000000000000000000001");
    expect(synapse.client.transport.type).toBe("custom");
  });
});
