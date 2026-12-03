// The island's exploration bridge (src/isle/islands/Explore.js), as the overlay sees it.
// All positions are virtual world coordinates in metres: x east, z south.
export type WaterKind = "sea" | "lake" | "river" | "swamp";
export type PlaceKind = "beach" | "lake" | "river" | "swamp";
export type GroundKind = WaterKind | "land";
export type Place = { name: string; vx: number; vz: number; r: number; yaw?: number; face?: { vx: number; vz: number } };
export type Places = { island: { name: string; cx: number; cz: number; half: number; key: string } } & Record<PlaceKind, Place[]>;
export type DiveSpot = { vx: number; vz: number; depth: number; kind: WaterKind };
// Where the eye is in the water: under it or not, which water, how far down the eye is and how deep the water is there (metres).
export type Underwater = { under: boolean; kind: WaterKind; name: string; depth: number; bed: number };
export type IslandMark = { key: string; cx: number; cz: number; half: number; known: boolean; name: string };
export type Explore = {
  readonly ready: boolean;
  readonly busy: boolean;
  where(): { vx: number; vz: number; yaw: number; h: number; kind: GroundKind; mode: string; playerMode: string };
  nameAt(vx: number, vz: number, kind: GroundKind): string;
  sampleAt(vx: number, vz: number): { h: number; kind: GroundKind };
  places(): Places | null;
  teleport(vx: number, vz: number, opts?: { yaw?: number; bank?: boolean; face?: { vx: number; vz: number } }): Promise<boolean>;
  // Water to go under: where the swimmer is, or the nearest worth it.
  findDive(): DiveSpot | null;
  // Go under there, in the island itself: no other screen, nothing loaded. Returns where, or null if there is no water.
  dive(): DiveSpot | null;
  // Come back up to the surface.
  surface(): void;
  // Hold or let go one of the swimmer's keys ("Space" rises, "KeyC" sinks).
  hold(code: string, on: boolean): void;
  underwater(): Underwater;
  islandsIn(cx: number, cz: number, span: number): IslandMark[];
  mapImage(cx: number, cz: number, span: number, px: number, rgba: Uint8ClampedArray): void;
};
export function getExplore(): Explore | null {
  const app = (window as unknown as { __islands?: { explore?: Explore } }).__islands;
  return app?.explore ?? null;
}
// The colours the waters are drawn in on the map and the buttons: as they look from above.
export const KIND_COLOUR: Record<GroundKind | PlaceKind, string> = {
  beach: "#e2d2a4",
  land: "#80a45c",
  sea: "#3f8fc0",
  lake: "#3f9a9c",
  river: "#7a9668",
  swamp: "#8a7a3e"
};
export const KIND_LABEL: Record<GroundKind | PlaceKind, string> = {
  beach: "Beach",
  land: "Land",
  sea: "Sea",
  lake: "Lake",
  river: "River",
  swamp: "Wetland"
};
