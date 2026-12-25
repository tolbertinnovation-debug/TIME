import { describe, expect, it } from "vitest";
import { appConfig, serviceAccount } from "../../src/lib/push-config";

const client = (name: string, id: string) => ({ client_info: { mobilesdk_app_id: id, android_client_info: { package_name: name } }, api_key: [{ current_key: "key" }] });
const file = { project_info: { project_id: "time", project_number: "12" }, client: [client("other.app", "a"), client("org.timeliberia.learn", "b")] };
const account = { project_id: "time", client_email: "x@time", private_key: "pem", token_uri: "https://token" };

describe("the Firebase settings", () => {
  it("are read from the two files, for this app", () => {
    expect(appConfig(JSON.stringify(file))).toEqual({ projectId: "time", senderId: "12", appId: "b", apiKey: "key" });
    expect(serviceAccount(JSON.stringify(account))).toEqual({ projectId: "time", email: "x@time", key: "pem", tokenUrl: "https://token" });
  });
  it("count for nothing when missing, damaged, for another app or incomplete", () => {
    for (const t of [undefined, "", "{", "null", "[]", JSON.stringify({ ...file, client: [client("other.app", "a")] })]) expect(appConfig(t)).toBeNull();
    for (const t of [undefined, "", "nonsense", JSON.stringify({ ...account, private_key: "" })]) expect(serviceAccount(t)).toBeNull();
  });
});
