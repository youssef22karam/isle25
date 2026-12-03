import { useCallback, useEffect, useRef, useState } from "react";
import { KIND_COLOUR, KIND_LABEL, type Explore, type GroundKind, type IslandMark, type PlaceKind, type Places } from "./explore";

// The map: a shaded relief of the archipelago drawn from the island generator's own fields. Drag to pan, pinch or
// wheel to zoom, tap to drop a pin, then travel to it. The four place buttons go round the island's named waters.

type View = { cx: number; cz: number; span: number };
type Pin = { vx: number; vz: number; kind: GroundKind; name: string; h: number };

const MIN_SPAN = 120;
const MAX_SPAN = 30000;
const RASTER = 208;
const QUICK: { kind: PlaceKind; label: string }[] = [
  { kind: "beach", label: "Beach" },
  { kind: "lake", label: "Lake" },
  { kind: "river", label: "River" },
  { kind: "swamp", label: "Wetlands" }
];

const scaleLabel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`);

export function MapPanel({ ex, busy, onClose, onVisit, onTeleport }: { ex: Explore; busy: boolean; onClose: () => void; onVisit: (kind: PlaceKind) => void; onTeleport: (vx: number, vz: number, name: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ cx: 0, cz: 0, span: 1800 });
  const raster = useRef<{ image: HTMLCanvasElement; view: View } | null>(null);
  const marks = useRef<{ places: Places | null; islands: IslandMark[] }>({ places: null, islands: [] });
  const me = useRef(ex.where());
  const pinRef = useRef<Pin | null>(null);
  const [pin, setPinState] = useState<Pin | null>(null);
  const [span, setSpan] = useState(1800);
  const [island, setIsland] = useState("");
  const timer = useRef(0);
  const setPin = (p: Pin | null) => {
    pinRef.current = p;
    setPinState(p);
  };

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const S = c.width;
    const v = view.current;
    const X = (wx: number) => ((wx - v.cx) / v.span + 0.5) * S;
    const Y = (wz: number) => ((wz - v.cz) / v.span + 0.5) * S;
    const u = S / 400; // drawing unit: the map is laid out as if 400 px wide
    g.fillStyle = "#0e2c54";
    g.fillRect(0, 0, S, S);
    const r = raster.current;
    if (r) {
      const k = (r.view.span / v.span) * S;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(r.image, X(r.view.cx - r.view.span / 2), Y(r.view.cz - r.view.span / 2), k, k);
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    const label = (text: string, x: number, y: number, size = 10.5, alpha = 0.95) => {
      g.font = `600 ${size * u}px ui-sans-serif, system-ui, sans-serif`;
      g.lineWidth = 3 * u;
      g.strokeStyle = `rgba(6,18,28,${0.75 * alpha})`;
      g.strokeText(text, x, y);
      g.fillStyle = `rgba(240,248,252,${alpha})`;
      g.fillText(text, x, y);
    };
    // Islands not yet raised: only their place is known.
    for (const isle of marks.current.islands) {
      const x = X(isle.cx);
      const y = Y(isle.cz);
      if (!isle.known) {
        g.setLineDash([5 * u, 5 * u]);
        g.strokeStyle = "rgba(200,225,240,0.55)";
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.arc(x, y, Math.max(6 * u, (isle.half * 0.55 * S) / v.span), 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        label("Uncharted island", x, y, 10, 0.8);
      } else if (v.span > 5200 && isle.name) label(isle.name, x, y, 12);
    }
    // The island's named waters and its beach.
    const places = marks.current.places;
    if (places && v.span <= 9000) {
      for (const kind of ["lake", "river", "swamp", "beach"] as PlaceKind[])
        for (const p of places[kind]) {
          const x = X(p.vx);
          const y = Y(p.vz);
          if (x < -40 || y < -40 || x > S + 40 || y > S + 40) continue;
          g.beginPath();
          g.arc(x, y, 3.6 * u, 0, Math.PI * 2);
          g.fillStyle = KIND_COLOUR[kind];
          g.fill();
          g.lineWidth = 1.4 * u;
          g.strokeStyle = "rgba(255,255,255,0.9)";
          g.stroke();
          if (v.span <= 4200 && p.name) label(p.name, x, y - 11 * u, 10);
        }
    }
    // The pin.
    const p = pinRef.current;
    if (p) {
      const x = X(p.vx);
      const y = Y(p.vz);
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x - 9 * u, y - 12 * u, x - 8 * u, y - 23 * u, x, y - 23 * u);
      g.bezierCurveTo(x + 8 * u, y - 23 * u, x + 9 * u, y - 12 * u, x, y);
      g.fillStyle = "#ff6b4a";
      g.fill();
      g.lineWidth = 1.5 * u;
      g.strokeStyle = "#fff";
      g.stroke();
      g.beginPath();
      g.arc(x, y - 15.5 * u, 2.8 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.fill();
    }
    // You: an arrow the way you face.
    {
      const w = me.current;
      const x = Math.min(S - 8 * u, Math.max(8 * u, X(w.vx)));
      const y = Math.min(S - 8 * u, Math.max(8 * u, Y(w.vz)));
      g.save();
      g.translate(x, y);
      g.rotate(-w.yaw);
      g.beginPath();
      g.moveTo(0, -9 * u);
      g.lineTo(6.5 * u, 7 * u);
      g.lineTo(0, 3.5 * u);
      g.lineTo(-6.5 * u, 7 * u);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.shadowColor = "rgba(0,0,0,0.6)";
      g.shadowBlur = 5 * u;
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1.6 * u;
      g.strokeStyle = "#1c6fb0";
      g.stroke();
      g.restore();
    }
    // Scale bar.
    {
      const nice = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((m) => (m / v.span) * S > 54 * u) ?? 10000;
      const w = (nice / v.span) * S;
      const x = 12 * u;
      const y = S - 12 * u;
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 1.6 * u;
      g.beginPath();
      g.moveTo(x, y - 4 * u);
      g.lineTo(x, y);
      g.lineTo(x + w, y);
      g.lineTo(x + w, y - 4 * u);
      g.stroke();
      g.textAlign = "left";
      label(scaleLabel(nice), x + 2 * u, y - 10 * u, 9.5);
    }
  }, []);

  // The relief itself is slow to sample: the old picture is stretched under the view while it moves, and a fresh one
  // made when it rests.
  const refresh = useCallback(
    (now = false) => {
      draw();
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => {
          const v = { ...view.current };
          // (a margin round the view, so a small pan shows ground rather than blank sea)
          const wide = { cx: v.cx, cz: v.cz, span: v.span * 1.3 };
          const image = raster.current?.image ?? document.createElement("canvas");
          image.width = image.height = RASTER;
          const g = image.getContext("2d")!;
          const data = g.createImageData(RASTER, RASTER);
          ex.mapImage(wide.cx, wide.cz, wide.span, RASTER, data.data);
          g.putImageData(data, 0, 0);
          raster.current = { image, view: wide };
          marks.current = { places: ex.places(), islands: ex.islandsIn(v.cx, v.cz, v.span * 1.2) };
          setSpan(v.span);
          setIsland(marks.current.places?.island.name ?? "");
          draw();
        },
        now ? 0 : 110
      );
    },
    [draw, ex]
  );

  // Open on where you are; keep your arrow moving.
  useEffect(() => {
    const c = canvas.current!;
    const fitCanvas = () => {
      const size = Math.round(c.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (size > 0 && c.width !== size) c.width = c.height = size;
    };
    fitCanvas();
    const w = ex.where();
    me.current = w;
    view.current = { cx: w.vx, cz: w.vz, span: 1800 };
    refresh(true);
    const t = window.setInterval(() => {
      me.current = ex.where();
      draw();
    }, 600);
    const onResize = () => {
      fitCanvas();
      draw();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(timer.current);
      window.removeEventListener("resize", onResize);
    };
  }, [draw, ex, refresh]);

  const zoom = useCallback(
    (factor: number, ax = 0.5, ay = 0.5) => {
      const v = view.current;
      const next = Math.min(MAX_SPAN, Math.max(MIN_SPAN, v.span * factor));
      // Keep the point under the fingers where it is.
      v.cx += (ax - 0.5) * (v.span - next);
      v.cz += (ay - 0.5) * (v.span - next);
      v.span = next;
      refresh();
    },
    [refresh]
  );

  // Fingers and mouse on the map.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number; at: number; moved: number; many: boolean } | null>(null);
  const pinch = useRef(0);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 1) press.current = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0, many: false };
    else {
      if (press.current) press.current.many = true;
      const [a, b] = [...touches.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = touches.current.get(e.pointerId);
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    if (press.current) press.current.moved += Math.abs(dx) + Math.abs(dy);
    const v = view.current;
    if (touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current > 0 && d > 0) zoom(pinch.current / d, ((a.x + b.x) / 2 - rect.left) / rect.width, ((a.y + b.y) / 2 - rect.top) / rect.height);
      pinch.current = d;
      return;
    }
    v.cx -= (dx / rect.width) * v.span;
    v.cz -= (dy / rect.height) * v.span;
    refresh();
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touches.current.delete(e.pointerId);
    pinch.current = 0;
    const p = press.current;
    if (touches.current.size > 0 || !p) return;
    press.current = null;
    if (p.many || p.moved > 9 || performance.now() - p.at > 600) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const v = view.current;
    const vx = v.cx + ((e.clientX - rect.left) / rect.width - 0.5) * v.span;
    const vz = v.cz + ((e.clientY - rect.top) / rect.height - 0.5) * v.span;
    const s = ex.sampleAt(vx, vz);
    setPin({ vx, vz, kind: s.kind, h: s.h, name: ex.nameAt(vx, vz, s.kind) });
    draw();
  };
  useEffect(() => {
    const c = canvas.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      zoom(Math.exp(e.deltaY * 0.0016), (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [zoom]);

  const locate = () => {
    const w = ex.where();
    me.current = w;
    view.current.cx = w.vx;
    view.current.cz = w.vz;
    refresh();
  };

  const small = "flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[rgba(8,18,28,0.72)] text-[17px] leading-none text-white/90 backdrop-blur hover:bg-[rgba(30,60,84,0.9)]";

  return (
    <div className="pointer-events-auto absolute inset-0 z-10 flex items-center justify-center bg-black/25 p-3" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex w-[min(94vw,440px,calc(100dvh-150px))] min-w-[250px] flex-col overflow-hidden rounded-3xl border border-[rgba(160,200,225,0.3)] bg-[rgba(8,18,28,0.82)] text-[#e8f2f8] shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold tracking-wide">{island || "Archipelago"}</div>
            <div className="text-[10.5px] uppercase tracking-[0.14em] text-[#8fb8cf]">Tap the map to pick a place · {scaleLabel(span)} across</div>
          </div>
          <button onClick={onClose} aria-label="Close the map" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-white/70 hover:bg-white/10">
            ✕
          </button>
        </div>

        <div className="relative mx-3 aspect-square overflow-hidden rounded-2xl bg-[#0e2c54]">
          <canvas ref={canvas} className="h-full w-full touch-none cursor-crosshair" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
          <div className="absolute right-2 top-2 flex flex-col gap-1.5">
            <button className={small} onClick={() => zoom(0.6)} aria-label="Zoom in">
              +
            </button>
            <button className={small} onClick={() => zoom(1 / 0.6)} aria-label="Zoom out">
              −
            </button>
            <button className={small} onClick={locate} aria-label="Centre on me" title="Centre on me">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <circle cx="12" cy="12" r="3.2" />
                <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
              </svg>
            </button>
          </div>
        </div>

        {/* one row under the map: the pin's place and the way there, or the four quick places */}
        <div className="flex min-h-[58px] items-center gap-2 px-3 py-2.5">
          {pin ? (
            <>
              <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40" style={{ background: KIND_COLOUR[pin.kind] }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">{pin.name || KIND_LABEL[pin.kind]}</div>
                <div className="text-[10.5px] text-[#8fb8cf]">
                  {KIND_LABEL[pin.kind]} · {pin.h >= 0 ? `${Math.round(pin.h)} m up` : `${(-pin.h).toFixed(1)} m deep`}
                </div>
              </div>
              <button onClick={() => (setPin(null), draw())} className="rounded-full px-2.5 py-2 text-[12px] text-white/60 hover:bg-white/10">
                Clear
              </button>
              <button disabled={busy} onClick={() => onTeleport(pin.vx, pin.vz, pin.name || KIND_LABEL[pin.kind])} className="rounded-full bg-[#2e7fb8] px-4 py-2 text-[13px] font-semibold text-white shadow hover:bg-[#3a8fca] disabled:opacity-50">
                Teleport
              </button>
            </>
          ) : (
            QUICK.map((q) => (
              <button key={q.kind} disabled={busy} onClick={() => onVisit(q.kind)} className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-1 py-2 text-[12px] font-medium hover:bg-white/15 disabled:opacity-50">
                <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: KIND_COLOUR[q.kind] }} />
                {q.label}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
