// The sound of a call: a ringing phone for the person called, a quieter tone for the caller while they wait.
// Made by the browser itself, so nothing is downloaded. Browsers stay silent until the page has been touched.
export function startTone(kind: "ring" | "wait"): () => void {
  let ctx: AudioContext | null = null;
  try { ctx = new AudioContext(); } catch { return () => {}; }
  const c = ctx;
  const beep = (at: number, hz: number, long: number) => {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(kind === "ring" ? 0.18 : 0.05, at + 0.03);
    g.gain.setValueAtTime(kind === "ring" ? 0.18 : 0.05, at + long - 0.05);
    g.gain.linearRampToValueAtTime(0, at + long);
    o.connect(g).connect(c.destination);
    o.start(at);
    o.stop(at + long);
  };
  const play = () => {
    if (c.state !== "running") return void c.resume().catch(() => {});
    const t = c.currentTime + 0.02;
    if (kind === "ring") { beep(t, 660, 0.35); beep(t + 0.4, 880, 0.35); beep(t + 0.8, 660, 0.35); try { navigator.vibrate?.([400, 200, 400]); } catch { /* not a phone */ } }
    else beep(t, 425, 1);
  };
  play();
  const timer = setInterval(play, kind === "ring" ? 2200 : 4000);
  return () => { clearInterval(timer); try { navigator.vibrate?.(0); } catch { /* not a phone */ } void c.close().catch(() => {}); };
}
