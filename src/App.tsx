import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MapPanel } from "./ui/MapPanel";
import { KIND_COLOUR, KIND_LABEL, getExplore, type DiveSpot, type Explore, type PlaceKind, type Underwater } from "./ui/explore";
// The page over the island: a map, quick travel, and going under. The island draws itself into #app (and builds its
// own controls); everything under water is part of that same world (src/isle/freshwater), so going under is only a
// matter of putting the swimmer's head below the surface. There is no other screen here and nothing is fetched.
const chrome = "border border-[rgba(160,200,225,0.32)] bg-[rgba(8,18,28,0.62)] text-[#e8f2f8] backdrop-blur-md";
const ABOVE: Underwater = { under: false, kind: "sea", name: "", depth: 0, bed: 0 };
function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  map: "M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4L15 6.5 9 4Zm0 0v13.5m6-11V20",
  travel: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  dive: "M3 8c2 0 2-1.5 4.5-1.5S10 8 12 8s2-1.5 4.5-1.5S19 8 21 8M12 11v8m-3.5-3 3.5 3.5 3.5-3.5",
  surface: "M3 8c2 0 2-1.5 4.5-1.5S10 8 12 8s2-1.5 4.5-1.5S19 8 21 8M12 20v-8m-3.5 3 3.5-3.5 3.5 3.5",
  rise: "m6 15 6-6 6 6",
  sink: "m6 9 6 6 6-6",
  fullscreen: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  fullscreenExit: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
};
// Full screen is asked of the whole page, so the island, its HUD and this overlay all come along. Older WebKit
// only knows the prefixed names.
type FullscreenDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
const fullscreenElement = () => document.fullscreenElement ?? (document as FullscreenDoc).webkitFullscreenElement ?? null;
const PLACES: { kind: PlaceKind; label: string }[] = [
  { kind: "beach", label: "Beach" },
  { kind: "lake", label: "Lake" },
  { kind: "river", label: "River" },
  { kind: "swamp", label: "Wetlands" }
];
// A button that holds one of the swimmer's keys for as long as it is pressed: up and down, for hands without a keyboard.
function Hold({ code, label, children }: { code: string; label: string; children: ReactNode }) {
  const set = (on: boolean) => () => getExplore()?.hold(code, on);
  useEffect(() => set(false), []);
  return (
    <button
      aria-label={label}
      title={label}
      className={`pointer-events-auto flex h-12 w-12 touch-none select-none items-center justify-center rounded-full ${chrome} active:bg-[rgba(46,127,184,0.85)]`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true)();
      }}
      onPointerUp={set(false)}
      onPointerCancel={set(false)}
      onLostPointerCapture={set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
export default function App() {
  const [ready, setReady] = useState(false);
  const [spot, setSpot] = useState<DiveSpot | null>(null);
  const [water, setWater] = useState<Underwater>(ABOVE);
  const [mapOpen, setMapOpen] = useState(false);
  const [travelOpen, setTravelOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  const [full, setFull] = useState(false);
  const turn = useRef<Record<string, number>>({});
  const under = useRef(false);
  const hinted = useRef(false);
  under.current = water.under;
  // Start the island (it draws into #app and builds its own HUD), and know when it is up.
  useEffect(() => {
    const up = () => setReady(true);
    window.addEventListener("isle:ready", up);
    // @ts-ignore -- the island is plain JavaScript modules
    import("./isle/islands-main.js").catch((e) => console.error(e));
    if (getExplore()?.ready) up();
    return () => window.removeEventListener("isle:ready", up);
  }, []);
  const say = useCallback((text: string) => {
    const id = Date.now();
    setToast({ text, id });
    window.setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), 2600);
  }, []);
  // Full screen: follow the page's own state (Esc and F11 leave it too), and ask for it or leave it on a press.
  useEffect(() => {
    const sync = () => setFull(!!fullscreenElement());
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);
  const toggleFull = useCallback(async () => {
    const doc = document as FullscreenDoc;
    const root = document.documentElement as FullscreenEl;
    try {
      if (fullscreenElement()) await (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.());
      else if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: "hide" });
      else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
      else say("Full screen isn't available in this browser");
    } catch {
      say("Full screen is blocked here — open the page in its own tab");
    }
  }, [say]);
  // Where the eye is in the water, and whether there is water here to go under: asked a few times a second.
  useEffect(() => {
    if (!ready) return;
    const look = () => {
      const ex = getExplore();
      if (!ex) return;
      const now = ex.underwater();
      setWater((was) => (was.under === now.under && was.kind === now.kind && was.name === now.name && Math.abs(was.depth - now.depth) < 0.05 && Math.abs(was.bed - now.bed) < 0.05 ? was : now));
      if (ex.busy || now.under) return;
      const next = ex.findDive();
      setSpot((was) => (was && next && was.kind === next.kind && Math.abs(was.depth - next.depth) < 0.5 ? was : next));
    };
    look();
    const t = window.setInterval(look, 300);
    return () => window.clearInterval(t);
  }, [ready]);
  // The first time under: how to swim, shown for a few seconds.
  useEffect(() => {
    if (!water.under || hinted.current) return;
    hinted.current = true;
    setHint(true);
    const t = window.setTimeout(() => setHint(false), 9000);
    return () => window.clearTimeout(t);
  }, [water.under]);
  const goUnder = useCallback(() => {
    const ex = getExplore();
    if (!ex || ex.busy) return;
    const found = ex.dive();
    if (!found) return say("No water deep enough to dive here");
    setMapOpen(false);
    setTravelOpen(false);
    say(ex.nameAt(found.vx, found.vz, found.kind) || KIND_LABEL[found.kind]);
  }, [say]);
  const comeUp = useCallback(() => getExplore()?.surface(), []);
  const travel = useCallback(
    async (ex: Explore, vx: number, vz: number, opts: { yaw?: number; bank?: boolean; face?: { vx: number; vz: number } }, name: string) => {
      setBusy(true);
      setMapOpen(false);
      setTravelOpen(false);
      try {
        ex.surface();
        await ex.teleport(vx, vz, opts);
        if (name) say(name);
      } finally {
        setBusy(false);
      }
    },
    [say]
  );
  // Beach / Lake / River / Wetlands: each press goes to the next one of its kind on this island.
  const visit = useCallback(
    (kind: PlaceKind) => {
      const ex = getExplore();
      if (!ex || ex.busy || busy) return;
      const places = ex.places();
      const list = places?.[kind] ?? [];
      if (!places || !list.length) return say(`No ${KIND_LABEL[kind].toLowerCase()} on this island`);
      const key = places.island.key + kind;
      const i = (turn.current[key] ?? 0) % list.length;
      turn.current[key] = i + 1;
      const p = list[i];
      void travel(ex, p.vx, p.vz, kind === "beach" ? { yaw: p.yaw, face: p.face } : { bank: true }, p.name || KIND_LABEL[kind]);
    },
    [busy, say, travel]
  );
  // Keys: M the map, X to go under and to come up again, R to come up.
  useEffect(() => {
    if (!ready) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyM") setMapOpen((o) => !o);
      else if (e.code === "KeyX") (under.current ? comeUp : goUnder)();
      else if (e.code === "KeyR" && under.current) comeUp();
      else if (e.code === "Escape") {
        setMapOpen(false);
        setTravelOpen(false);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [ready, goUnder, comeUp]);
  useEffect(() => {
    if ((mapOpen || travelOpen) && document.pointerLockElement) document.exitPointerLock?.();
  }, [mapOpen, travelOpen]);
  const ex = ready ? getExplore() : null;
  const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const round = `pointer-events-auto flex h-[42px] w-[42px] items-center justify-center rounded-full ${chrome} transition-colors hover:bg-[rgba(30,60,84,0.8)]`;
  const pill = `pointer-events-auto flex h-11 items-center gap-2 rounded-full pl-3.5 pr-4 text-[13.5px] font-semibold shadow-lg ${chrome} hover:bg-[rgba(30,60,84,0.85)]`;
  if (!ready) return null;
  return (
    <>
      {/* the rail: round buttons in the top-right corner — the map, quick travel and, under them, full screen */}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-2">
        <button className={round + (mapOpen ? " !bg-[#2e7fb8]" : "")} onClick={() => (setMapOpen(!mapOpen), setTravelOpen(false))} aria-label="Map" title="Map (M)">
          <Icon d={ICON.map} />
        </button>
        <div className="relative">
          <button className={round + (travelOpen ? " !bg-[#2e7fb8]" : "")} onClick={() => setTravelOpen(!travelOpen)} aria-label="Quick travel" title="Quick travel">
            <Icon d={ICON.travel} />
          </button>
          {travelOpen && (
            <div className={`pointer-events-auto absolute right-[50px] top-0 flex w-[136px] flex-col gap-1 rounded-2xl p-1.5 ${chrome}`}>
              {PLACES.map((p) => (
                <button key={p.kind} disabled={busy} onClick={() => visit(p.kind)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium hover:bg-white/10 disabled:opacity-50">
                  <span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/30" style={{ background: KIND_COLOUR[p.kind] }} />
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className={round + (full ? " !bg-[#2e7fb8]" : "")} onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} aria-pressed={full} title={full ? "Exit full screen" : "Full screen"}>
          <Icon d={full ? ICON.fullscreenExit : ICON.fullscreen} />
        </button>
      </div>
      {/* under water: which water this is, how far down the eye is and how deep the bed lies */}
      <div className={`pointer-events-none absolute left-1/2 top-3 max-w-[62vw] -translate-x-1/2 rounded-2xl px-3.5 py-2 shadow-lg transition-opacity duration-300 ${chrome} ${water.under && !mapOpen ? "opacity-100" : "opacity-0"}`}>
        <div className="flex items-center justify-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: KIND_COLOUR[water.kind] }} />
          <span className="truncate text-[13px] font-semibold tracking-wide">{water.name || KIND_LABEL[water.kind]}</span>
        </div>
        <div className="mt-0.5 whitespace-nowrap text-center font-mono text-[10.5px] tabular-nums text-white/60">
          {KIND_LABEL[water.kind].toUpperCase()} · {water.depth.toFixed(1)} m down · bed {water.bed.toFixed(1)} m
        </div>
      </div>
      {/* up and down, for hands without a keyboard */}
      {water.under && !mapOpen && (
        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-3">
          <Hold code="Space" label="Swim up (Space)">
            <Icon d={ICON.rise} size={20} />
          </Hold>
          <Hold code="KeyC" label="Swim down (C)">
            <Icon d={ICON.sink} size={20} />
          </Hold>
        </div>
      )}
      {/* going under and coming up: low in the middle, clear of the stick and the pads */}
      <div className={`absolute bottom-5 left-1/2 -translate-x-1/2 transition-all duration-300 ${(spot || water.under) && !mapOpen ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}>
        {water.under ? (
          <button onClick={comeUp} title="Come up (X)" className={pill}>
            <Icon d={ICON.surface} size={19} />
            Surface
          </button>
        ) : (
          <button onClick={goUnder} title="Dive in (X)" className={pill}>
            <Icon d={ICON.dive} size={19} />
            Dive
            {spot && <span className="ml-0.5 h-2.5 w-2.5 rounded-full ring-1 ring-white/30" style={{ background: KIND_COLOUR[spot.kind] }} title={KIND_LABEL[spot.kind]} />}
          </button>
        )}
      </div>
      <div className={`pointer-events-none absolute bottom-[76px] left-1/2 w-max max-w-[92vw] -translate-x-1/2 rounded-full px-3.5 py-1.5 text-center text-[11.5px] text-white/80 transition-opacity duration-700 ${chrome} ${hint && water.under && !mapOpen ? "opacity-100" : "opacity-0"}`}>
        {coarse ? "Stick swims the way you look · drag to look · ▲ ▼ rise and sink" : "W swims the way you look · Space / C rise and sink · X comes up"}
      </div>
      {toast && (
        <div key={toast.id} className={`absolute left-1/2 top-[66px] -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-medium shadow-lg ${chrome}`}>
          {toast.text}
        </div>
      )}
      {mapOpen && ex && <MapPanel ex={ex} busy={busy} onClose={() => setMapOpen(false)} onVisit={visit} onTeleport={(vx, vz, name) => void travel(ex, vx, vz, {}, name)} />}
    </>
  );
}
