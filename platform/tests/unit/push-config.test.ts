import { describe, expect, it } from "vitest";
import { appConfig, serviceAccount, showsMessages } from "../../src/lib/push-config";

const client = (name: string, id: string) => ({ client_info: { mobilesdk_app_id: id, android_client_info: { package_name: name } }, api_key: [{ current_key: "key" }] });
const file = { project_info: { project_id: "time", project_number: "12" }, client: [client("other.app", "a"), client("org.timeliberia.learn", "b")] };
const account = { project_id: "time", client_email: "x@time", private_key: "pem", token_uri: "https://token" };

it("sends messages only to app versions that show them", () => {
  for (const v of ["1.2.0", "1.10.3", "2.0.0"]) expect(showsMessages(`Mozilla/5.0 (Android) TIMELearningApp/${v}`)).toBe(true);
  for (const ua of [null, "Mozilla/5.0", "x TIMELearningApp/1.1.0", "x TIMELearningApp/1.0.4"]) expect(showsMessages(ua)).toBe(false);
});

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
