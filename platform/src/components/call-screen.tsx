"use client";

// A voice or video call inside the platform. LiveKit carries the sound and picture.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DisconnectReason, LocalVideoTrack, Room, RoomEvent, Track, VideoPresets, type Participant, type VideoTrack } from "livekit-client";
import { endOpenCallAction, joinCallAction, leaveCallAction } from "@/app/call-actions";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { ALONE_MINUTES, CALL_LABEL, RING_SECONDS } from "@/lib/call-rules";
import type { OpenCall } from "@/lib/class-call";
import { tellApp } from "@/lib/time-app";
import { startTone } from "@/lib/ring-tone";

type Stage = "joining" | "on" | "back" | "over";
// The first versions of the TIME app could not use the camera.
const oldApp = () => /TIMELearningApp\/1\.0\./.test(navigator.userAgent);
const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;

function Picture({ track, mirror }: { track: VideoTrack; mirror: boolean }) {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    track.attach(v);
    return () => { track.detach(v); };
  }, [track]);
  return <video ref={el} autoPlay playsInline muted className={mirror ? "mirror" : undefined} />;
}

export function CallScreen({ me, call }: { me: string; call: Omit<OpenCall, "room"> }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("joining");
  const [ending, setEnding] = useState("The call has ended.");
  const [problem, setProblem] = useState<string | null>(null);
  const [silent, setSilent] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  // Counts the changes in the call, so the screen is drawn again after each.
  const [, setTick] = useState(0);
  const [room, setRoom] = useState<Room | null>(null);
  const sound = useRef<HTMLDivElement>(null);
  const met = useRef(false);
  const over = useRef(false);
  const caller = call.startedById === me;
  const people = new Map(call.people.map((p) => [p.id, p]));
  const who = (id: string) => people.get(id) ?? { id, name: "Someone", photo: null };

  const finish = useCallback((text: string) => {
    if (over.current) return;
    over.current = true;
    setEnding(text);
    setStage("over");
  }, []);

  const turnOn = useCallback(async (r: Room, what: "mic" | "camera", on: boolean) => {
    try {
      if (what === "mic") await r.localParticipant.setMicrophoneEnabled(on);
      else await r.localParticipant.setCameraEnabled(on);
      setProblem(null);
    } catch {
      setProblem(what === "mic"
        ? "Your microphone could not be used, so others cannot hear you. Allow the microphone for TIME Learning in your phone's settings, then tap the microphone."
        : oldApp() ? "This version of the TIME app cannot use the camera. You can still talk. For video, use version 1.1.0 or newer of the app, or open learn.timeliberia.org in Chrome."
          : "Your camera could not be used. You can still talk. Allow the camera for TIME Learning, then tap the camera.");
    }
    setTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let left = false;
    const r = new Room({
      adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true,
      // Small pictures: made for phones on mobile data.
      videoCaptureDefaults: { resolution: VideoPresets.h360.resolution, facingMode: "user" },
      publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180] },
    });
    const changed = () => setTick((n) => n + 1);
    const arrived = () => { met.current = true; setAnswered(true); changed(); };
    r.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) sound.current?.append(track.attach());
      changed();
    });
    r.on(RoomEvent.TrackUnsubscribed, (track) => { if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove()); changed(); });
    for (const e of [RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged] as const) r.on(e, changed);
    r.on(RoomEvent.ParticipantConnected, arrived);
    r.on(RoomEvent.ParticipantDisconnected, () => {
      changed();
      if (call.direct && r.remoteParticipants.size === 0) { void leaveCallAction(call.id).catch(() => {}); finish("The call has ended."); void r.disconnect(); }
    });
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setSilent(!r.canPlaybackAudio));
    r.on(RoomEvent.Reconnecting, () => setStage("back"));
    r.on(RoomEvent.Reconnected, () => setStage("on"));
    r.on(RoomEvent.Disconnected, (reason) => {
      if (left) return;
      finish(reason === DisconnectReason.DUPLICATE_IDENTITY ? "You joined this call on another device."
        : reason === DisconnectReason.ROOM_DELETED ? (call.direct && !met.current ? "They could not take your call." : "The call has ended.")
          : "Your connection was lost.");
    });
    (async () => {
      try {
        const pass = await joinCallAction(call.id);
        if (left) return;
        if ("error" in pass) return finish(pass.error);
        await r.connect(pass.url, pass.token);
        if (left) return void r.disconnect();
        setRoom(r);
        setStage("on");
        if (r.remoteParticipants.size) arrived();
        setSilent(!r.canPlaybackAudio);
        // One after the other: the phone asks for each on its own.
        if (!call.quiet) await turnOn(r, "mic", true);
        if (!left && call.kind === "VIDEO" && !call.quiet) await turnOn(r, "camera", true);
      } catch {
        if (!left) finish("The call could not be connected. Check your internet connection and try again.");
      }
    })();
    return () => { left = true; void r.disconnect(); };
  }, [call.id, call.direct, call.kind, call.quiet, finish, turnOn]);

  const on = stage === "on" || stage === "back";
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    // Keeps the phone's screen on during the call.
    let lock: WakeLockSentinel | null = null, gone = false;
    navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    // The TIME app keeps the call going when the phone is locked or another app is open.
    tellApp({ type: "in-call", on: true });
    return () => { tellApp({ type: "in-call", on: false }); clearInterval(timer); gone = true; void lock?.release().catch(() => {}); };
  }, [on]);

  const waiting = on && call.direct && caller && !answered;
  useEffect(() => (waiting ? startTone("wait") : undefined), [waiting]);

  const alone = on && room?.remoteParticipants.size === 0;
  // Nobody answered, or everybody else went: the call does not stay open for nothing.
  useEffect(() => {
    if (!alone || !room) return;
    const timer = setTimeout(() => {
      void leaveCallAction(call.id).catch(() => {});
      finish(call.direct ? "No answer." : "Nobody else was in the call, so it was closed.");
      void room.disconnect();
    }, (call.direct ? RING_SECONDS : ALONE_MINUTES * 60) * 1000);
    return () => clearTimeout(timer);
  }, [alone, room, call.id, call.direct, finish]);

  async function hangUp(everyone: boolean) {
    setBusy(true);
    over.current = true;
    await room?.disconnect();
    await (everyone ? endOpenCallAction(call.id) : leaveCallAction(call.id)).catch(() => {});
    router.replace(call.href);
    router.refresh();
  }

  async function turnCamera() {
    const track = room?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if (!(track instanceof LocalVideoTrack)) return;
    const back = track.mediaStreamTrack.getSettings().facingMode === "environment";
    await track.restartTrack({ facingMode: back ? "user" : "environment", resolution: VideoPresets.h360.resolution }).catch(() => setProblem("The other camera could not be used."));
    setTick((n) => n + 1);
  }

  if (stage === "over") {
    return (
      <div className="call-screen call-over" role="alertdialog" aria-label={CALL_LABEL[call.kind]}>
        <h1>{ending}</h1>
        {seconds > 0 && answered && <p>{clock(seconds)}</p>}
        <a className="btn" href={call.href}>Back to the chat</a>
      </div>
    );
  }

  const list: Participant[] = room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];
  const speaking = new Set(room?.activeSpeakers.map((p) => p.identity));
  const picture = (p: Participant) => { const pub = p.getTrackPublication(Track.Source.Camera); return pub && !pub.isMuted ? pub.videoTrack : undefined; };
  const micOn = Boolean(room?.localParticipant.isMicrophoneEnabled), cameraOn = Boolean(room?.localParticipant.isCameraEnabled);
  const other = call.direct ? call.people.find((p) => p.id !== me) : undefined;
  return (
    <section className={`call-screen ${call.direct ? "direct" : ""}`} aria-label={CALL_LABEL[call.kind]}>
      <header>
        <h1>{call.title}</h1>
        <p role="status">{stage === "joining" ? "Connecting…" : stage === "back" ? "Weak connection. Trying again…" : waiting ? "Calling…" : `${call.direct ? "" : `${list.length} in the call · `}${clock(seconds)}`}</p>
      </header>
      {waiting && other && <div className="call-waiting"><Avatar name={other.name} photo={other.photo} size={120} /></div>}
      <ul className={`call-people n${Math.min(list.length, 3)}`} aria-label="In the call">
        {list.map((p) => {
          const person = who(p.identity), track = picture(p), mine = p.identity === me;
          return (
            <li key={p.identity} className={`${speaking.has(p.identity) ? "speaking" : ""} ${mine ? "mine" : ""} ${track ? "seen" : ""}`}>
              {track ? <Picture track={track} mirror={mine && track.mediaStreamTrack.getSettings().facingMode !== "environment"} /> : <Avatar name={person.name} photo={person.photo} size={84} />}
              <span className="call-name">{!p.isMicrophoneEnabled && <Icon name="micoff" size={14} />}{mine ? "You" : person.name}{!p.isMicrophoneEnabled && <span className="skip"> (microphone off)</span>}</span>
            </li>
          );
        })}
      </ul>
      {(problem || silent) && (
        <div className="call-note" role="alert">
          {problem && <p>{problem}</p>}
          {silent && <button type="button" className="btn sm" onClick={() => void room?.startAudio()}>Tap to hear the call</button>}
        </div>
      )}
      <div className="call-bar">
        <button type="button" className={`call-btn ${micOn ? "" : "off"}`} disabled={!room} aria-pressed={micOn} title={micOn ? "Turn microphone off" : "Turn microphone on"} onClick={() => room && void turnOn(room, "mic", !micOn)}><Icon name={micOn ? "mic" : "micoff"} size={24} /></button>
        <button type="button" className={`call-btn ${cameraOn ? "" : "off"}`} disabled={!room} aria-pressed={cameraOn} title={cameraOn ? "Turn camera off" : "Turn camera on"} onClick={() => room && void turnOn(room, "camera", !cameraOn)}><Icon name={cameraOn ? "video" : "videooff"} size={24} /></button>
        {cameraOn && <button type="button" className="call-btn" title="Use the other camera" onClick={() => void turnCamera()}><Icon name="turn" size={24} /></button>}
        <button type="button" className="call-btn end" disabled={busy} title={call.direct ? "End call" : "Leave call"} onClick={() => void hangUp(false)}><Icon name="phone" size={24} /></button>
        {call.mayEnd && !call.direct && <button type="button" className="btn danger sm" disabled={busy} onClick={() => void hangUp(true)}>End for everyone</button>}
      </div>
      <div ref={sound} hidden />
    </section>
  );
}
