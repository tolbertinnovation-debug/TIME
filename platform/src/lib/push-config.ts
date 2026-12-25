// Reads the two files Firebase gives, as pasted into the host's settings.
export const APP_PACKAGE = "org.timeliberia.learn";
export type AppConfig = { projectId: string; senderId: string; appId: string; apiKey: string };
export type ServiceAccount = { projectId: string; email: string; key: string; tokenUrl: string };

const parse = (text: string | undefined) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
const all = <T extends Record<string, unknown>>(o: T): T | null => (Object.values(o).every((v) => typeof v === "string" && v) ? o : null);

// google-services.json, for this app only.
export function appConfig(text: string | undefined): AppConfig | null {
  const file = parse(text);
  const client = file?.client?.find?.((c: { client_info?: { android_client_info?: { package_name?: string } } }) => c?.client_info?.android_client_info?.package_name === APP_PACKAGE);
  return client ? all({ projectId: file.project_info?.project_id, senderId: file.project_info?.project_number, appId: client.client_info.mobilesdk_app_id, apiKey: client.api_key?.[0]?.current_key }) : null;
}

export function serviceAccount(text: string | undefined): ServiceAccount | null {
  const file = parse(text);
  return file ? all({ projectId: file.project_id, email: file.client_email, key: file.private_key, tokenUrl: file.token_uri }) : null;
}

// Version 1.1.0 of the app knows only calls; later ones also show new messages.
export function showsMessages(userAgent: string | null): boolean {
  const [, major, minor] = /TIMELearningApp\/(\d+)\.(\d+)/.exec(userAgent ?? "") ?? [];
  return Number(major) > 1 || (Number(major) === 1 && Number(minor) >= 2);
}
