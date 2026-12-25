import { Icon } from "@/components/icons";

// "About this chat": what sat beside a group chat, now behind a button at the top of it.
export function RoomInfo({ children }: { children: React.ReactNode }) {
  return (
    <details className="room-info" name="room-top">
      <summary title="About this chat"><Icon name="users" size={22} /><span className="skip">About this chat</span></summary>
      <div className="room-panel stack">{children}</div>
    </details>
  );
}
