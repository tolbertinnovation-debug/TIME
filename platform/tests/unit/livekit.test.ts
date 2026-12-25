import { describe, expect, it } from "vitest";
import { livekitKeys } from "../../src/lib/livekit";

const all = { LIVEKIT_URL: " wss://time.livekit.cloud/ ", LIVEKIT_API_KEY: "key", LIVEKIT_API_SECRET: "secret " };
describe("the LiveKit keys", () => {
  it("are read, forgiving stray spaces", () => expect(livekitKeys(all)).toEqual({ url: "wss://time.livekit.cloud", key: "key", secret: "secret" }));
  it("take the address as LiveKit's page shows it", () => {
    for (const u of ["time.livekit.cloud", "https://time.livekit.cloud/"]) expect(livekitKeys({ ...all, LIVEKIT_URL: u })?.url).toBe("wss://time.livekit.cloud");
  });
  it("count only when all three are there and the address is a LiveKit one", () => {
    for (const k of Object.keys(all)) expect(livekitKeys({ ...all, [k]: "" })).toBeNull();
    expect(livekitKeys({ ...all, LIVEKIT_URL: "https://cloud.livekit.io" })).toBeNull();
    expect(livekitKeys({})).toBeNull();
  });
});
