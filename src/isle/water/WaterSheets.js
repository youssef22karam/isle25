// Water, cheaply: the surfaces and the murk under them. Two draw calls, no extra pass, no render target.
//
//   the sea      ONE flat transparent sheet at sea level that follows the camera (a fan of rings round the eye,
//                fine near it and coarse far away). One draw call.
//   fresh water  every lake, river and marsh as its own flat sheet at ITS OWN water level — the level field of
//                the hydrology data (data.fLevel) — all of them merged into ONE mesh. One more draw call for
//                however many bodies there are; rebuilt when the terrain window moves.
//   the eye      each frame: whose water is over the camera (the bodies' own type weights, the very ones the
//                shaders read), where its surface is, and whether the eye is under it. That drives the frame's
//                cameraUnderwater switch and the murk every shader mixes toward: blue-green in the sea,
//                greener to browner in fresh water by the same weights.
//
// The murk's distances are not chosen here: they are bound to the kelp generation radius (marine/SeakelpMath.js).
// The physics is untouched: the walker and the boat keep to the ground as before (the app's DryQuery).
import { Mesh } from '../engine/scene/Mesh.js';
import { BufferGeometry, Float32BufferAttribute } from '../engine/geometry/index.js';
import { LAYERS } from '../engine/render/SceneRenderer.js';
import { FrameUniforms, G } from '../engine/render/Frame.js';
import { inlandWeights } from '../islands/InlandWater.js';
import { MURK_START, MURK_END } from '../marine/SeakelpMath.js';
import { createSheetMaterial, sheetWave, SEA_WAVE_AMP, FRESH_WAVE_AMP, FRESH_WAVE_STRETCH } from './SheetMaterial.js';
// ---- the sea sheet's mesh
const SEA_SPOKES = 96; // vertices round each ring
const SEA_FIRST_RING = 0.75; // m
const SEA_GROWTH_NEAR = 1.07; // each ring is this much wider than the last, out to SEA_NEAR ...
const SEA_NEAR = 160; // m
const SEA_GROWTH_FAR = 1.24; // ... and this much wider beyond it, where the sheet lies flat
// ---- the fresh sheets' mesh
const CELL = 4; // window texels per sheet cell (8 m cells at the window's 2 m texel)
const MARGIN = 2; // cells a body's sheet reaches past its own cells: covers the smoothed weights' edge
const SAME_LEVEL = 0.05; // m: cells within this of each other's level are one body's flat sheet
// both sheets draw before the other transparents (air motes, glass), the fresh ones first
const SHEET_ORDER = - 20;
// ---- the murk each water mixes toward (scene units at full day): blue-green in the sea, greener in a lake,
// olive in a river, brown in a swamp or marsh — blended by the weights of the water over the eye
const MURK = {
	sea: [ 0.030, 0.150, 0.175 ],
	lake: [ 0.055, 0.150, 0.090 ],
	river: [ 0.090, 0.140, 0.068 ],
	swamp: [ 0.125, 0.105, 0.045 ],
};
// kn body codes that are inland water: 2 lake, 3 river, 4 tributary channel, 5 swamp, 6 estuary
const isFresh = ( b ) => b >= 2 && b <= 6;
// One flat fan of rings round the origin, out to `reach` metres. 1 + rings * spokes vertices.
function buildSeaGeometry( reach ) {
	const radii = [];
	for ( let r = SEA_FIRST_RING; r < reach; r *= r < SEA_NEAR ? SEA_GROWTH_NEAR : SEA_GROWTH_FAR ) radii.push( r );
	radii.push( reach );
	const S = SEA_SPOKES;
	const pos = new Float32Array( ( 1 + radii.length * S ) * 3 );
	for ( let k = 0; k < radii.length; k ++ ) for ( let s = 0; s < S; s ++ ) {
		const a = s / S * Math.PI * 2, o = ( 1 + k * S + s ) * 3;
		pos[ o ] = Math.cos( a ) * radii[ k ];
		pos[ o + 2 ] = Math.sin( a ) * radii[ k ];
	}
	const idx = [];
	for ( let s = 0; s < S; s ++ ) idx.push( 0, 1 + ( s + 1 ) % S, 1 + s );
	for ( let k = 0; k + 1 < radii.length; k ++ ) for ( let s = 0; s < S; s ++ ) {
		const a = 1 + k * S + s, b = 1 + k * S + ( s + 1 ) % S, c = a + S, d = b + S;
		idx.push( a, b, c, b, d, c );
	}
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	geo.setIndex( idx );
	geo.computeBoundingSphere();
	return geo;
}
// Every lake, river and marsh of the terrain window as a flat sheet at its own level, merged into one geometry.
// A body is a run of connected cells of one kind (lake / river / marsh) at one level; its level is the mean of
// the hydrology level field over its texels. Each cell belongs to exactly one body, so no two sheets overlap.
function buildFreshGeometry( data ) {
	const res = data.res, n = Math.floor( res / CELL ), body = data.fBody, level = data.fLevel;
	const count = new Uint16Array( n * n ), sum = new Float32Array( n * n ), kind = new Uint8Array( n * n );
	for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {
		let c = 0, s = 0, lake = 0, river = 0, swamp = 0;
		for ( let v = 0; v < CELL; v ++ ) {
			const row = ( j * CELL + v ) * res + i * CELL;
			for ( let u = 0; u < CELL; u ++ ) {
				const b = body[ row + u ];
				if ( ! isFresh( b ) ) continue;
				c ++;
				s += level[ row + u ];
				if ( b === 2 ) lake ++; else if ( b === 5 ) swamp ++; else river ++;
			}
		}
		if ( ! c ) continue;
		const q = j * n + i;
		count[ q ] = c;
		sum[ q ] = s;
		kind[ q ] = lake >= river && lake >= swamp ? 1 : river >= swamp ? 2 : 3;
	}
	// the bodies: flood fill over cells of one kind and one level
	const owner = new Int32Array( n * n ).fill( - 1 ), bodies = [], stack = [];
	for ( let q0 = 0; q0 < n * n; q0 ++ ) {
		if ( ! count[ q0 ] || owner[ q0 ] >= 0 ) continue;
		const id = bodies.length, k0 = kind[ q0 ], l0 = sum[ q0 ] / count[ q0 ];
		let cells = 0, texels = 0, total = 0;
		owner[ q0 ] = id;
		stack.push( q0 );
		while ( stack.length ) {
			const q = stack.pop(), i = q % n, j = ( q - i ) / n;
			cells ++;
			texels += count[ q ];
			total += sum[ q ];
			for ( let dj = - 1; dj <= 1; dj ++ ) for ( let di = - 1; di <= 1; di ++ ) {
				const ii = i + di, jj = j + dj;
				if ( ii < 0 || jj < 0 || ii >= n || jj >= n ) continue;
				const p = jj * n + ii;
				if ( owner[ p ] >= 0 || ! count[ p ] || kind[ p ] !== k0 || Math.abs( sum[ p ] / count[ p ] - l0 ) > SAME_LEVEL ) continue;
				owner[ p ] = id;
				stack.push( p );
			}
		}
		bodies.push( { kind: k0 === 1 ? 'lake' : k0 === 2 ? 'river' : 'marsh', level: total / texels, cells } );
	}
	// each sheet reaches a little past its body's own cells: the smoothed weights (and so the drawn water) do
	for ( let m = 0; m < MARGIN; m ++ ) {
		const grown = [];
		for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {
			if ( owner[ j * n + i ] >= 0 ) continue;
			let o = - 1;
			for ( let dj = - 1; dj <= 1 && o < 0; dj ++ ) for ( let di = - 1; di <= 1 && o < 0; di ++ ) {
				const ii = i + di, jj = j + dj;
				if ( ii >= 0 && jj >= 0 && ii < n && jj < n ) o = owner[ jj * n + ii ];
			}
			if ( o >= 0 ) grown.push( j * n + i, o );
		}
		for ( let a = 0; a < grown.length; a += 2 ) owner[ grown[ a ] ] = grown[ a + 1 ];
	}
	// one quad per cell at its body's level; vertices shared within a body, so each body is one flat sheet
	const pos = [], idx = [], seen = new Map(), W = n + 1;
	const size = CELL * data.texel, origin = data.origin;
	const vertex = ( id, i, j ) => {
		const key = ( id * W + j ) * W + i;
		let v = seen.get( key );
		if ( v === undefined ) {
			v = pos.length / 3;
			seen.set( key, v );
			pos.push( origin + i * size, bodies[ id ].level, origin + j * size );
		}
		return v;
	};
	let quads = 0;
	for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {
		const id = owner[ j * n + i ];
		if ( id < 0 ) continue;
		const a = vertex( id, i, j ), b = vertex( id, i + 1, j ), c = vertex( id, i, j + 1 ), d = vertex( id, i + 1, j + 1 );
		idx.push( a, c, b, b, c, d );
		quads ++;
	}
	// no fresh water in this window: one empty triangle keeps the mesh (and its pipeline) alive, hidden
	if ( ! quads ) { pos.push( 0, 0, 0, 0, 0, 0, 0, 0, 0 ); idx.push( 0, 1, 2 ); }
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	geo.setIndex( idx );
	geo.computeBoundingSphere();
	return { geo, quads, bodies };
}
// The bodies' type weights at a local place: lake, river, swamp and their clamped sum — bilinear over the packed
// window texels, the same arithmetic as the shaders' terrainInland() on the same numbers.
function sampleWeights( data, x, z, out ) {
	out.lake = out.river = out.swamp = out.w = 0;
	const P = inlandWeights(), res = data.res;
	if ( ! P || P.length !== res * res * 4 ) return out;
	if ( x < data.origin || z < data.origin || x > data.origin + data.size || z > data.origin + data.size ) return out;
	const fx = Math.min( Math.max( ( x - data.origin ) / data.size * res - 0.5, 0 ), res - 1.001 );
	const fz = Math.min( Math.max( ( z - data.origin ) / data.size * res - 0.5, 0 ), res - 1.001 );
	const ix = Math.floor( fx ), iz = Math.floor( fz ), tx = fx - ix, tz = fz - iz;
	const a = ( iz * res + ix ) * 4, b = a + 4, c = a + res * 4, d = c + 4;
	const at = ( o ) => ( P[ a + o ] * ( 1 - tx ) + P[ b + o ] * tx ) * ( 1 - tz ) + ( P[ c + o ] * ( 1 - tx ) + P[ d + o ] * tx ) * tz;
	out.lake = at( 1 );
	out.river = at( 2 );
	out.swamp = at( 3 );
	out.w = Math.min( 1, Math.max( 0, out.lake + out.river + out.swamp ) );
	return out;
}
// the hydrology level field at a local place (nearest window texel)
function levelAt( data, x, z ) {
	const res = data.res;
	const i = Math.min( res - 1, Math.max( 0, Math.floor( ( x - data.origin ) / data.texel ) ) );
	const j = Math.min( res - 1, Math.max( 0, Math.floor( ( z - data.origin ) / data.texel ) ) );
	return data.fLevel[ j * res + i ] || 0;
}
export class WaterSheets {
	// scene: the scene; data: the terrain window (ArchipelagoData); terrainGPU: its GPU side; camera: for its far plane
	constructor( { scene, data, terrainGPU, camera } ) {
		this.data = data;
		// ---- the sea: one sheet, one draw call
		const reach = Math.min( Math.max( ( camera && camera.far ) || 20000, 2000 ), 60000 ) * 0.98;
		this.seaMaterial = createSheetMaterial( { terrainGPU, fresh: false } );
		this.sea = new Mesh( buildSeaGeometry( reach ), this.seaMaterial );
		this.sea.name = 'SeaSheet';
		this.sea.frustumCulled = false; // it is always round the eye
		this.sea.castShadow = false;
		this.sea.receiveShadow = false;
		this.sea.renderOrder = SHEET_ORDER + 1;
		this.sea.layers.set( LAYERS.WATER ); // only the scene's one transparent pass draws this layer
		scene.add( this.sea );
		// ---- every lake, river and marsh: one merged mesh, one more draw call
		const built = buildFreshGeometry( data );
		this.freshMaterial = createSheetMaterial( { terrainGPU, fresh: true } );
		this.fresh = new Mesh( built.geo, this.freshMaterial );
		this.fresh.name = 'FreshSheets';
		this.fresh.castShadow = false;
		this.fresh.receiveShadow = false;
		this.fresh.renderOrder = SHEET_ORDER;
		this.fresh.layers.set( LAYERS.WATER );
		this.fresh.visible = built.quads > 0;
		this.bodies = built.bodies;
		this.freshQuads = built.quads;
		scene.add( this.fresh );
		// the water over the eye (see update)
		this.eye = { wet: false, under: false, surface: 0, level: 0, lake: 0, river: 0, swamp: 0, w: 0 };
	}
	// the terrain window moved (a floating-origin shift refilled it): lay the fresh sheets out again
	rebuild() {
		const built = buildFreshGeometry( this.data );
		const old = this.fresh.geometry;
		this.fresh.geometry = built.geo;
		this.fresh.visible = built.quads > 0;
		this.bodies = built.bodies;
		this.freshQuads = built.quads;
		if ( old ) old.dispose();
	}
	// Each frame, after the camera has moved: the sea sheet follows it, and the water over the eye is worked out.
	// Returns { wet, under, surface, level, lake, river, swamp, w } and writes the frame's murk fields.
	update( dt, camera ) {
		const data = this.data, cam = camera.position, eye = this.eye;
		const seaLevel = G.seaLevel.value || 0;
		this.sea.position.set( cam.x, seaLevel, cam.z );
		// the waves are a function of the true (virtual) place: a floating-origin shift does not jump them
		this.seaMaterial.uniforms.worldShift.value.set( data.offsetX, data.offsetZ );
		this.freshMaterial.uniforms.worldShift.value.set( data.offsetX, data.offsetZ );
		// ---- whose water is over the eye, where is its surface, and is the eye under it?
		sampleWeights( data, cam.x, cam.z, eye );
		const inland = eye.w > 0.5; // the same line the two sheets are divided along
		eye.level = inland ? levelAt( data, cam.x, cam.z ) : seaLevel;
		const vx = cam.x + data.offsetX, vz = cam.z + data.offsetZ, t = G.time.value;
		eye.surface = eye.level + ( inland ? sheetWave( vx, vz, t, FRESH_WAVE_AMP, FRESH_WAVE_STRETCH ) : sheetWave( vx, vz, t, SEA_WAVE_AMP, 1 ) );
		eye.wet = data.heightAt( cam.x, cam.z ) < eye.level;
		// a few centimetres of give, so an eye right at the surface does not flicker between the two states
		eye.under = eye.wet && cam.y < eye.surface + ( eye.under ? 0.04 : - 0.04 );
		// ---- the murk of that water: its colour by the same weights; its distances from the kelp radius
		const F = FrameUniforms.fields;
		const day = Math.max( 0.14, 1 - ( G.night.value || 0 ) * 0.84 ); // the kelp world's own day factor
		const k = eye.w / Math.max( eye.lake + eye.river + eye.swamp, 1e-3 );
		const tone = ( i ) => ( MURK.sea[ i ] * ( 1 - eye.w ) + ( eye.lake * MURK.lake[ i ] + eye.river * MURK.river[ i ] + eye.swamp * MURK.swamp[ i ] ) * k ) * day;
		F.murkColor.value.setRGB( tone( 0 ), tone( 1 ), tone( 2 ) );
		F.murkStart.value = MURK_START;
		F.murkEnd.value = MURK_END;
		F.murkLevel.value = eye.surface;
		return eye;
	}
	// what is drawn: for the summary and the console (window.__islands.water.stats())
	stats() {
		const tris = ( m ) => ( m.visible && m.geometry.index ? m.geometry.index.count / 3 : 0 );
		return { drawCalls: 1 + ( this.fresh.visible ? 1 : 0 ), seaTriangles: tris( this.sea ), freshBodies: this.bodies.length, freshTriangles: tris( this.fresh ) };
	}
}
