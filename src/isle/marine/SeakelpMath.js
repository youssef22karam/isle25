// ============================================================================
// seakelp2 math, multi-depth seabed bathymetry, Surface Nets & Mesh builder
// ============================================================================
const { sin, cos, sqrt, min, max, abs, floor, PI, pow, atan2, hypot, exp, round } = Math;
export const TAU = PI * 2;

let _seed = 20261110;
export const rnd = () => {
	_seed = ( _seed + 0x6D2B79F5 ) | 0;
	let t = Math.imul( _seed ^ ( _seed >>> 15 ), 1 | _seed );
	t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t;
	return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;
};
export const rr = ( a, b ) => a + ( b - a ) * rnd();
export const rseed = ( s ) => { _seed = ( 20261110 + Math.imul( s, 7919 ) ) | 0; };
export const clamp = ( x, a, b ) => ( x < a ? a : x > b ? b : x );
export const mix = ( a, b, t ) => a + ( b - a ) * t;
export const sstep = ( a, b, x ) => {
	x = clamp( ( x - a ) / ( b - a ), 0, 1 );
	return x * x * ( 3 - 2 * x );
};

export const ihash = ( x, y, z ) => {
	let h = ( Math.imul( x, 374761393 ) + Math.imul( y, 668265263 ) + Math.imul( z, 1274126177 ) ) | 0;
	h = Math.imul( h ^ ( h >>> 13 ), 1274126177 );
	return ( ( h ^ ( h >>> 16 ) ) >>> 0 ) / 4294967296;
};
export const vnoise = ( x, y, z ) => {
	const ix = floor( x ), iy = floor( y ), iz = floor( z );
	let fx = x - ix, fy = y - iy, fz = z - iz;
	fx = fx * fx * ( 3 - 2 * fx ); fy = fy * fy * ( 3 - 2 * fy ); fz = fz * fz * ( 3 - 2 * fz );
	const a = mix( mix( ihash( ix, iy, iz ), ihash( ix + 1, iy, iz ), fx ), mix( ihash( ix, iy + 1, iz ), ihash( ix + 1, iy + 1, iz ), fx ), fy );
	const b = mix( mix( ihash( ix, iy, iz + 1 ), ihash( ix + 1, iy, iz + 1 ), fx ), mix( ihash( ix, iy + 1, iz + 1 ), ihash( ix + 1, iy + 1, iz + 1 ), fx ), fy );
	return mix( a, b, fz );
};
export const fbm = ( x, y, z, o = 4 ) => {
	let a = 0.5, s = 0;
	for ( let i = 0; i < o; i ++ ) {
		s += a * vnoise( x, y, z );
		x = x * 2.03 + 17.1; y = y * 2.03 + 31.7; z = z * 2.03 + 5.3;
		a *= 0.5;
	}
	return s / ( 1 - 2 * a );
};

// Exact seakelp2 continuous multi-depth sea floor elevation across (-∞, +∞):
// ranges from sunlit shallow coral reefs & shoals (~ -6m to -24m), mid-depth kelp
// basins (~ -35m to -70m), deep sponge canyons (~ -90m to -135m), down to abyssal
// trenches (~ -165m to -210m), C1-smoothly capped below sea level so open-ocean
// seamounts remain submerged coral reefs and never poke above the ocean surface.
export const seakelpFloorRaw = ( x, z ) => {
	const u = sin( x * 0.0045 + cos( z * 0.0038 ) * 1.5 ) * 0.5 + cos( z * 0.0041 - sin( x * 0.0033 ) * 1.5 ) * 0.5;
	const v = sin( x * 0.013 - z * 0.011 + 1.7 ) * 0.5 + cos( x * 0.009 + z * 0.015 - 0.8 ) * 0.5;
	const w = sin( x * 0.029 + sin( z * 0.025 ) ) * 0.5 + cos( z * 0.027 - cos( x * 0.021 ) ) * 0.5;
	const tr = max( 0, 1 - abs( sin( x * 0.0027 + z * 0.0021 + sin( x * 0.0045 ) * 0.8 ) ) * 4.2 );
	const trench = tr * tr * - 68;
	const pk = max( 0, u * 0.6 + v * 0.4 - 0.15 );
	const peak = pk * pk * 48;
	return - 62 + u * 64 + v * 28 + w * 11 + trench + peak;
};

export const seakelpSeaFloor = ( x, z ) => {
	const raw = seakelpFloorRaw( x, z );
	if ( raw <= - 18 ) return raw;
	return - 6.0 - 12.0 * exp( - ( raw + 18.0 ) / 12.0 );
};

export const depthZoneName = ( y ) => {
	const d = - y;
	if ( d < 25 ) return 'Shallow Reef & Shoals';
	if ( d < 70 ) return 'Kelp Forest Basin';
	if ( d < 125 ) return 'Deep Twilight Canyon';
	return 'Abyssal Trench';
};

// quaternion helpers
export const qAxis = ( x, y, z, a ) => {
	const l = hypot( x, y, z ) || 1, s = sin( a / 2 ) / l;
	return [ x * s, y * s, z * s, cos( a / 2 ) ];
};
export const qMul = ( a, b ) => [
	a[ 3 ] * b[ 0 ] + a[ 0 ] * b[ 3 ] + a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ],
	a[ 3 ] * b[ 1 ] - a[ 0 ] * b[ 2 ] + a[ 1 ] * b[ 3 ] + a[ 2 ] * b[ 0 ],
	a[ 3 ] * b[ 2 ] + a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] + a[ 2 ] * b[ 3 ],
	a[ 3 ] * b[ 3 ] - a[ 0 ] * b[ 0 ] - a[ 1 ] * b[ 1 ] - a[ 2 ] * b[ 2 ],
];
export const qRand = () => {
	const q = [ rr( - 1, 1 ), rr( - 1, 1 ), rr( - 1, 1 ), rr( - 1, 1 ) ];
	const l = hypot( ...q ) || 1;
	return q.map( ( v ) => v / l );
};
export const qFromY = ( nx, ny, nz ) => {
	if ( ny < - 0.9999 ) return [ 1, 0, 0, 0 ];
	const q = [ nz, 0, - nx, 1 + ny ];
	const l = hypot( ...q );
	return q.map( ( v ) => v / l );
};

// Infinite streaming chunk grid parameters (exact seakelp2 values)
export const VS = 0.75;
export const CELL_N = 96;          // 96 * 0.75 = 72m owned span per chunk
export const CHUNK_W = CELL_N * VS; // 72m
export const NX_C = CELL_N + 4;    // 100 (divisible by 4, includes 2-voxel border padding)
export const NY_C = 80;            // 80 voxels (60m vertical terrain-following window)
export const NZ_C = CELL_N + 4;    // 100
export const OY_REL = - 10.5;      // vertical window relative to baseY: [-10.5m, +49.5m]
export const SUBCELLS = 3;         // 3x3 subcells of 24m each per 72m chunk
export const CELLW = 24;
export const NCHUNK = 7; // 3 small + 3 large rock chunk meshes + pebbles
// ---------------------------------------------------------------- the kelp field's ONE radius
// KELP_RADIUS is the horizontal distance (m) from the eye out to which the seakelp world exists. Warm-up,
// streaming, culling and the terrain's floor mask (Marine.js) all ask a chunk the same question — does any part
// of it lie inside that circle? (chunkInKelpRadius) — so everything within KELP_RADIUS of the eye is generated,
// and nothing that lies wholly outside it is built or drawn. A chunk already built is only freed once it is
// beyond KELP_KEEP_RADIUS, so standing on a boundary does not rebuild a chunk at every step; chunks in that
// band are never drawn and never newly generated.
export const KELP_RADIUS = 128; export const KELP_KEEP_RADIUS = KELP_RADIUS + 32;
// The underwater murk is bound to that radius (water/WaterSheets.js -> the frame's murk fields -> every shader,
// and the kelp shaders' own fog()): clear out to MURK_START, then mixed toward the murk colour, all murk from
// MURK_END = KELP_RADIUS - 15 m on. The generation edge lies 15 m beyond full murk, so from under water the
// ungenerated sea cannot be seen. Change KELP_RADIUS and these follow.
export const MURK_START = 20; export const MURK_END = KELP_RADIUS - 15;
// squared horizontal distance from the virtual point (vx, vz) to the nearest point of chunk (cx, cz); 0 inside it
export function chunkDist2( cx, cz, vx, vz ) { const x0 = cx * CHUNK_W, z0 = cz * CHUNK_W; const dx = vx < x0 ? x0 - vx : vx > x0 + CHUNK_W ? vx - x0 - CHUNK_W : 0; const dz = vz < z0 ? z0 - vz : vz > z0 + CHUNK_W ? vz - z0 - CHUNK_W : 0; return dx * dx + dz * dz; }
// the one test: is any part of chunk (cx, cz) within `radius` of (vx, vz)?
export function chunkInKelpRadius( cx, cz, vx, vz, radius = KELP_RADIUS ) { return chunkDist2( cx, cz, vx, vz ) < radius * radius; }

// ---------------------------------------------------------------- naive surface nets (for standalone SDF meshes like whale fluke)
export function surfaceNets( D, nx, ny, nz ) {
	let pos = new Float32Array( 1 << 19 ), nv = 0;
	let idx = new Uint32Array( 1 << 20 ), ni = 0;
	const sl = nx * ny;
	let cur = new Int32Array( sl ), prev = new Int32Array( sl );
	for ( let z = 0; z < nz - 1; z ++ ) {
		for ( let y = 0; y < ny - 1; y ++ ) {
			let i0 = nx * ( y + ny * z );
			for ( let x = 0; x < nx - 1; x ++, i0 ++ ) {
				const d0 = D[ i0 ], d1 = D[ i0 + 1 ], d2 = D[ i0 + nx ], d3 = D[ i0 + nx + 1 ];
				const d4 = D[ i0 + sl ], d5 = D[ i0 + sl + 1 ], d6 = D[ i0 + sl + nx ], d7 = D[ i0 + sl + nx + 1 ];
				const m = ( d0 > 0 ) | ( ( d1 > 0 ) << 1 ) | ( ( d2 > 0 ) << 2 ) | ( ( d3 > 0 ) << 3 ) | ( ( d4 > 0 ) << 4 ) | ( ( d5 > 0 ) << 5 ) | ( ( d6 > 0 ) << 6 ) | ( ( d7 > 0 ) << 7 );
				if ( m === 0 || m === 255 ) continue;
				let sx = 0, sy = 0, sz = 0, n = 0, t;
				if ( ( d0 > 0 ) !== ( d1 > 0 ) ) { t = d0 / ( d0 - d1 ); sx += t; n ++; }
				if ( ( d2 > 0 ) !== ( d3 > 0 ) ) { t = d2 / ( d2 - d3 ); sx += t; sy += 1; n ++; }
				if ( ( d4 > 0 ) !== ( d5 > 0 ) ) { t = d4 / ( d4 - d5 ); sx += t; sz += 1; n ++; }
				if ( ( d6 > 0 ) !== ( d7 > 0 ) ) { t = d6 / ( d6 - d7 ); sx += t; sy += 1; sz += 1; n ++; }
				if ( ( d0 > 0 ) !== ( d2 > 0 ) ) { t = d0 / ( d0 - d2 ); sy += t; n ++; }
				if ( ( d1 > 0 ) !== ( d3 > 0 ) ) { t = d1 / ( d1 - d3 ); sy += t; sx += 1; n ++; }
				if ( ( d4 > 0 ) !== ( d6 > 0 ) ) { t = d4 / ( d4 - d6 ); sy += t; sz += 1; n ++; }
				if ( ( d5 > 0 ) !== ( d7 > 0 ) ) { t = d5 / ( d5 - d7 ); sy += t; sx += 1; sz += 1; n ++; }
				if ( ( d0 > 0 ) !== ( d4 > 0 ) ) { t = d0 / ( d0 - d4 ); sz += t; n ++; }
				if ( ( d1 > 0 ) !== ( d5 > 0 ) ) { t = d1 / ( d1 - d5 ); sz += t; sx += 1; n ++; }
				if ( ( d2 > 0 ) !== ( d6 > 0 ) ) { t = d2 / ( d2 - d6 ); sz += t; sy += 1; n ++; }
				if ( ( d3 > 0 ) !== ( d7 > 0 ) ) { t = d3 / ( d3 - d7 ); sz += t; sx += 1; sy += 1; n ++; }
				if ( nv * 3 + 3 > pos.length ) { const p2 = new Float32Array( pos.length * 2 ); p2.set( pos ); pos = p2; }
				const vi = nv ++;
				pos[ vi * 3 ] = x + sx / n; pos[ vi * 3 + 1 ] = y + sy / n; pos[ vi * 3 + 2 ] = z + sz / n;
				const ci = x + nx * y;
				cur[ ci ] = vi;
				if ( ni + 18 > idx.length ) { const i2 = new Uint32Array( idx.length * 2 ); i2.set( idx ); idx = i2; }
				const s0 = d0 > 0;
				let a, b, c, d;
				if ( ( d1 > 0 ) !== s0 && y > 0 && z > 0 ) {
					a = vi; b = cur[ ci - nx ]; c = prev[ ci - nx ]; d = prev[ ci ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
				if ( ( d2 > 0 ) !== s0 && x > 0 && z > 0 ) {
					a = vi; b = prev[ ci ]; c = prev[ ci - 1 ]; d = cur[ ci - 1 ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
				if ( ( d4 > 0 ) !== s0 && x > 0 && y > 0 ) {
					a = vi; b = cur[ ci - 1 ]; c = cur[ ci - 1 - nx ]; d = cur[ ci - nx ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
			}
		}
		const tmp = cur; cur = prev; prev = tmp;
	}
	return { pos: pos.subarray( 0, nv * 3 ), idx: idx.subarray( 0, ni ), nv, ni };
}

// Seamless chunk surface nets: computes vertices in [1..nx-3] and emits quads in [2..nx-3],
// guaranteeing 100% crack-free stitching across all neighboring chunk boundaries.
let _snPos = new Float32Array( 1 << 18 );
let _snIdx = new Uint32Array( 1 << 19 );
const _snCur = new Int32Array( NX_C * NY_C );
const _snPrev = new Int32Array( NX_C * NY_C );

export function surfaceNetsChunk( D, nx, ny, nz ) {
	let pos = _snPos, nv = 0;
	let idx = _snIdx, ni = 0;
	const sl = nx * ny;
	let cur = _snCur, prev = _snPrev;
	for ( let z = 1; z <= nz - 3; z ++ ) {
		for ( let y = 0; y < ny - 1; y ++ ) {
			let i0 = nx * ( y + ny * z ) + 1;
			for ( let x = 1; x <= nx - 3; x ++, i0 ++ ) {
				const d0 = D[ i0 ], d1 = D[ i0 + 1 ], d2 = D[ i0 + nx ], d3 = D[ i0 + nx + 1 ];
				const d4 = D[ i0 + sl ], d5 = D[ i0 + sl + 1 ], d6 = D[ i0 + sl + nx ], d7 = D[ i0 + sl + nx + 1 ];
				const m = ( d0 > 0 ) | ( ( d1 > 0 ) << 1 ) | ( ( d2 > 0 ) << 2 ) | ( ( d3 > 0 ) << 3 ) | ( ( d4 > 0 ) << 4 ) | ( ( d5 > 0 ) << 5 ) | ( ( d6 > 0 ) << 6 ) | ( ( d7 > 0 ) << 7 );
				if ( m === 0 || m === 255 ) continue;
				let sx = 0, sy = 0, sz = 0, n = 0, t;
				if ( ( d0 > 0 ) !== ( d1 > 0 ) ) { t = d0 / ( d0 - d1 ); sx += t; n ++; }
				if ( ( d2 > 0 ) !== ( d3 > 0 ) ) { t = d2 / ( d2 - d3 ); sx += t; sy += 1; n ++; }
				if ( ( d4 > 0 ) !== ( d5 > 0 ) ) { t = d4 / ( d4 - d5 ); sx += t; sz += 1; n ++; }
				if ( ( d6 > 0 ) !== ( d7 > 0 ) ) { t = d6 / ( d6 - d7 ); sx += t; sy += 1; sz += 1; n ++; }
				if ( ( d0 > 0 ) !== ( d2 > 0 ) ) { t = d0 / ( d0 - d2 ); sy += t; n ++; }
				if ( ( d1 > 0 ) !== ( d3 > 0 ) ) { t = d1 / ( d1 - d3 ); sy += t; sx += 1; n ++; }
				if ( ( d4 > 0 ) !== ( d6 > 0 ) ) { t = d4 / ( d4 - d6 ); sy += t; sz += 1; n ++; }
				if ( ( d5 > 0 ) !== ( d7 > 0 ) ) { t = d5 / ( d5 - d7 ); sy += t; sx += 1; sz += 1; n ++; }
				if ( ( d0 > 0 ) !== ( d4 > 0 ) ) { t = d0 / ( d0 - d4 ); sz += t; n ++; }
				if ( ( d1 > 0 ) !== ( d5 > 0 ) ) { t = d1 / ( d1 - d5 ); sz += t; sx += 1; n ++; }
				if ( ( d2 > 0 ) !== ( d6 > 0 ) ) { t = d2 / ( d2 - d6 ); sz += t; sy += 1; n ++; }
				if ( ( d3 > 0 ) !== ( d7 > 0 ) ) { t = d3 / ( d3 - d7 ); sz += t; sx += 1; sy += 1; n ++; }
				if ( nv * 3 + 3 > pos.length ) { const p2 = new Float32Array( pos.length * 2 ); p2.set( pos ); pos = _snPos = p2; }
				const vi = nv ++;
				pos[ vi * 3 ] = x + sx / n; pos[ vi * 3 + 1 ] = y + sy / n; pos[ vi * 3 + 2 ] = z + sz / n;
				const ci = x + nx * y;
				cur[ ci ] = vi;
				if ( x < 2 || z < 2 ) continue;
				if ( ni + 18 > idx.length ) { const i2 = new Uint32Array( idx.length * 2 ); i2.set( idx ); idx = _snIdx = i2; }
				const s0 = d0 > 0;
				let a, b, c, d;
				if ( ( d1 > 0 ) !== s0 && y > 0 ) {
					a = vi; b = cur[ ci - nx ]; c = prev[ ci - nx ]; d = prev[ ci ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
				if ( ( d2 > 0 ) !== s0 ) {
					a = vi; b = prev[ ci ]; c = prev[ ci - 1 ]; d = cur[ ci - 1 ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
				if ( ( d4 > 0 ) !== s0 && y > 0 ) {
					a = vi; b = cur[ ci - 1 ]; c = cur[ ci - 1 - nx ]; d = cur[ ci - nx ];
					if ( s0 ) { idx[ ni ++ ] = a; idx[ ni ++ ] = b; idx[ ni ++ ] = c; idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = d; }
					else { idx[ ni ++ ] = a; idx[ ni ++ ] = c; idx[ ni ++ ] = b; idx[ ni ++ ] = a; idx[ ni ++ ] = d; idx[ ni ++ ] = c; }
				}
			}
		}
		const tmp = cur; cur = prev; prev = tmp;
	}
	return { pos: pos.slice( 0, nv * 3 ), idx: idx.slice( 0, ni ), nv, ni };
}

// trilinear sampler factory over a scalar grid (grid coords)
export const sampler3 = ( D, nx, ny, nz ) => ( x, y, z ) => {
	x = clamp( x, 0, nx - 1.001 ); y = clamp( y, 0, ny - 1.001 ); z = clamp( z, 0, nz - 1.001 );
	const ix = x | 0, iy = y | 0, iz = z | 0, fx = x - ix, fy = y - iy, fz = z - iz;
	const i = ix + nx * ( iy + ny * iz ), sl = nx * ny;
	const a = mix( mix( D[ i ], D[ i + 1 ], fx ), mix( D[ i + nx ], D[ i + nx + 1 ], fx ), fy );
	const b = mix( mix( D[ i + sl ], D[ i + sl + 1 ], fx ), mix( D[ i + sl + nx ], D[ i + sl + nx + 1 ], fx ), fy );
	return mix( a, b, fz );
};

// ---------------------------------------------------------------- mesh builder (solid vertex format: f32x3 pos, snorm8x4 normal+aux)
export class SeakelpMesh {
	constructor() { this.p = []; this.i = []; this.aux = []; }
	v( x, y, z, aux = 1 ) { this.p.push( x, y, z ); this.aux.push( aux ); return this.p.length / 3 - 1; }
	tri( a, b, c ) { this.i.push( a, b, c ); }
	quad( a, b, c, d ) { this.i.push( a, b, c, a, c, d ); }
	sweep( pts, w, h, upFn, caps = true ) {
		const rings = [];
		for ( let k = 0; k < pts.length; k ++ ) {
			const p = pts[ k ], a = pts[ max( k - 1, 0 ) ], b = pts[ min( k + 1, pts.length - 1 ) ];
			let tx = b[ 0 ] - a[ 0 ], ty = b[ 1 ] - a[ 1 ], tz = b[ 2 ] - a[ 2 ];
			const tl = hypot( tx, ty, tz ) || 1; tx /= tl; ty /= tl; tz /= tl;
			const u0 = upFn ? upFn( p, k ) : [ 0, 1, 0 ];
			let sx = u0[ 1 ] * tz - u0[ 2 ] * ty, sy = u0[ 2 ] * tx - u0[ 0 ] * tz, sz = u0[ 0 ] * ty - u0[ 1 ] * tx;
			const sl = hypot( sx, sy, sz ) || 1; sx /= sl; sy /= sl; sz /= sl;
			const ux = ty * sz - tz * sy, uy = tz * sx - tx * sz, uz = tx * sy - ty * sx;
			const ww = typeof w === 'function' ? w( k ) : w, hh = typeof h === 'function' ? h( k ) : h;
			const c = [ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ].map( ( [ e, f ] ) => [
				p[ 0 ] + sx * e * ww / 2 + ux * f * hh / 2,
				p[ 1 ] + sy * e * ww / 2 + uy * f * hh / 2,
				p[ 2 ] + sz * e * ww / 2 + uz * f * hh / 2,
			] );
			const r = [];
			for ( let s = 0; s < 4; s ++ ) { r.push( this.v( ...c[ s ] ), this.v( ...c[ ( s + 1 ) % 4 ] ) ); }
			rings.push( r );
			if ( caps && ( k === 0 || k === pts.length - 1 ) ) {
				const q = c.map( ( cc ) => this.v( ...cc ) );
				if ( k === 0 ) this.quad( q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ] ); else this.quad( q[ 3 ], q[ 2 ], q[ 1 ], q[ 0 ] );
			}
		}
		for ( let k = 0; k < rings.length - 1; k ++ ) for ( let s = 0; s < 4; s ++ ) {
			const a = rings[ k ][ s * 2 ], b = rings[ k ][ s * 2 + 1 ], c = rings[ k + 1 ][ s * 2 + 1 ], d = rings[ k + 1 ][ s * 2 ];
			this.quad( a, d, c, b );
		}
	}
	tube( pts, rad, sides = 6, capEnd = true, auxFn = null ) {
		const rings = [];
		let ux = 0.31, uy = 0.9, uz = 0.3;
		for ( let k = 0; k < pts.length; k ++ ) {
			const p = pts[ k ], a = pts[ max( k - 1, 0 ) ], b = pts[ min( k + 1, pts.length - 1 ) ];
			let tx = b[ 0 ] - a[ 0 ], ty = b[ 1 ] - a[ 1 ], tz = b[ 2 ] - a[ 2 ];
			const tl = hypot( tx, ty, tz ) || 1; tx /= tl; ty /= tl; tz /= tl;
			let sx = uy * tz - uz * ty, sy = uz * tx - ux * tz, sz = ux * ty - uy * tx;
			const sl = hypot( sx, sy, sz ) || 1; sx /= sl; sy /= sl; sz /= sl;
			ux = ty * sz - tz * sy; uy = tz * sx - tx * sz; uz = tx * sy - ty * sx;
			const r = typeof rad === 'function' ? rad( k ) : rad, ring = [];
			for ( let s = 0; s < sides; s ++ ) {
				const an = s / sides * TAU;
				ring.push( this.v(
					p[ 0 ] + ( sx * cos( an ) + ux * sin( an ) ) * r,
					p[ 1 ] + ( sy * cos( an ) + uy * sin( an ) ) * r,
					p[ 2 ] + ( sz * cos( an ) + uz * sin( an ) ) * r,
					auxFn ? auxFn( k ) : min( 1, 0.35 + 0.65 * k / ( pts.length - 1 ) ),
				) );
			}
			rings.push( ring );
		}
		for ( let k = 0; k < rings.length - 1; k ++ ) for ( let s = 0; s < sides; s ++ ) {
			const s2 = ( s + 1 ) % sides; this.quad( rings[ k ][ s ], rings[ k ][ s2 ], rings[ k + 1 ][ s2 ], rings[ k + 1 ][ s ] );
		}
		if ( capEnd ) {
			const e = pts[ pts.length - 1 ], c = this.v( e[ 0 ], e[ 1 ], e[ 2 ], auxFn ? auxFn( pts.length - 1 ) : 1 );
			const r = rings[ rings.length - 1 ];
			for ( let s = 0; s < sides; s ++ ) this.tri( r[ s ], r[ ( s + 1 ) % sides ], c );
		}
	}
	build( nrmFn ) {
		const n = this.p.length / 3, P = this.p, I = this.i, N = new Float32Array( n * 3 );
		for ( let t = 0; t < I.length; t += 3 ) {
			const a = I[ t ] * 3, b = I[ t + 1 ] * 3, c = I[ t + 2 ] * 3;
			const ux = P[ b ] - P[ a ], uy = P[ b + 1 ] - P[ a + 1 ], uz = P[ b + 2 ] - P[ a + 2 ];
			const vx = P[ c ] - P[ a ], vy = P[ c + 1 ] - P[ a + 1 ], vz = P[ c + 2 ] - P[ a + 2 ];
			const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
			for ( const k of [ a, b, c ] ) { N[ k ] += nx; N[ k + 1 ] += ny; N[ k + 2 ] += nz; }
		}
		const vb = new ArrayBuffer( n * 16 ), f = new Float32Array( vb ), s = new Int8Array( vb );
		for ( let k = 0; k < n; k ++ ) {
			let nx = N[ k * 3 ], ny = N[ k * 3 + 1 ], nz = N[ k * 3 + 2 ];
			if ( nrmFn ) { const q = nrmFn( P[ k * 3 ], P[ k * 3 + 1 ], P[ k * 3 + 2 ], nx, ny, nz ); nx = q[ 0 ]; ny = q[ 1 ]; nz = q[ 2 ]; }
			const l = hypot( nx, ny, nz ) || 1;
			f[ k * 4 ] = P[ k * 3 ]; f[ k * 4 + 1 ] = P[ k * 3 + 1 ]; f[ k * 4 + 2 ] = P[ k * 3 + 2 ];
			s[ k * 16 + 12 ] = round( nx / l * 127 );
			s[ k * 16 + 13 ] = round( ny / l * 127 );
			s[ k * 16 + 14 ] = round( nz / l * 127 );
			s[ k * 16 + 15 ] = round( clamp( this.aux[ k ], - 1, 1 ) * 127 );
		}
		return { vb, ib: new Uint32Array( I ), nv: n };
	}
}

export function icosphere( sub, fn ) {
	const m = new SeakelpMesh(), t = ( 1 + sqrt( 5 ) ) / 2;
	const V = [ [ - 1, t, 0 ], [ 1, t, 0 ], [ - 1, - t, 0 ], [ 1, - t, 0 ], [ 0, - 1, t ], [ 0, 1, t ], [ 0, - 1, - t ], [ 0, 1, - t ], [ t, 0, - 1 ], [ t, 0, 1 ], [ - t, 0, - 1 ], [ - t, 0, 1 ] ]
		.map( ( v ) => { const l = hypot( ...v ); return v.map( ( c ) => c / l ); } );
	let F = [ [ 0, 11, 5 ], [ 0, 5, 1 ], [ 0, 1, 7 ], [ 0, 7, 10 ], [ 0, 10, 11 ], [ 1, 5, 9 ], [ 5, 11, 4 ], [ 11, 10, 2 ], [ 10, 7, 6 ], [ 7, 1, 8 ], [ 3, 9, 4 ], [ 3, 4, 2 ], [ 3, 2, 6 ], [ 3, 6, 8 ], [ 3, 8, 9 ], [ 4, 9, 5 ], [ 2, 4, 11 ], [ 6, 2, 10 ], [ 8, 6, 7 ], [ 9, 8, 1 ] ];
	for ( let s = 0; s < sub; s ++ ) {
		const cache = new Map(), F2 = [];
		const mid = ( a, b ) => {
			const key = a < b ? a * 65536 + b : b * 65536 + a;
			let r = cache.get( key );
			if ( r === undefined ) {
				const p = [ 0, 1, 2 ].map( ( k ) => V[ a ][ k ] + V[ b ][ k ] );
				const l = hypot( ...p );
				V.push( p.map( ( c ) => c / l ) );
				r = V.length - 1;
				cache.set( key, r );
			}
			return r;
		};
		for ( const [ a, b, c ] of F ) {
			const ab = mid( a, b ), bc = mid( b, c ), ca = mid( c, a );
			F2.push( [ a, ab, ca ], [ b, bc, ab ], [ c, ca, bc ], [ ab, bc, ca ] );
		}
		F = F2;
	}
	for ( const v of V ) { const p = fn ? fn( v[ 0 ], v[ 1 ], v[ 2 ] ) : v; m.v( p[ 0 ], p[ 1 ], p[ 2 ] ); }
	for ( const f of F ) m.tri( f[ 0 ], f[ 1 ], f[ 2 ] );
	return m;
}
