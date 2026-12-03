import {
	Vector2, Vector3, Mesh, InstancedBufferGeometry,
	Float32BufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute,
} from '../engine/index.js';
import { ShaderModule, UniformBlock, Material, commonModule } from '../engine/webgpu.js';
import { G } from '../core/Globals.js';
import { LAYERS } from '../core/SceneRenderer.js';
import { srgb } from '../world/terrain/TerrainShading.js';
import { mulberry32 } from './FloraTextures.js';

const GRASS_CELL = 12; // metres per streaming grass cell
const GRASS_REC = 8; // aTuft(x, y, z, scale), aStyle(yaw, tint, kind, phase)

const sstep = ( a, b, x ) => {

	const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};

function hashGrid( ix, iz, salt ) {

	let r = ( Math.imul( ix | 0, 668265261 ) ^ Math.imul( iz | 0, 374761393 ) ^ Math.imul( salt | 0, 625341585 ) ) >>> 0;
	r = Math.imul( r ^ ( r >>> 15 ), 2246822507 );
	r = Math.imul( r ^ ( r >>> 13 ), 3266489909 );
	return ( ( r ^ ( r >>> 16 ) ) >>> 0 ) / 4294967296;

}

function vnoise2( x, z, salt = 7 ) {

	const ix = Math.floor( x ), iz = Math.floor( z );
	let fx = x - ix, fz = z - iz;
	fx = fx * fx * ( 3 - 2 * fx );
	fz = fz * fz * ( 3 - 2 * fz );
	const a = hashGrid( ix, iz, salt );
	const b = hashGrid( ix + 1, iz, salt );
	const c = hashGrid( ix, iz + 1, salt );
	const d = hashGrid( ix + 1, iz + 1, salt );
	return ( a + ( b - a ) * fx ) * ( 1 - fz ) + ( c + ( d - c ) * fx ) * fz;

}

// Ultra-light yet lush coverage tiers (57% fewer triangles per tuft than before, wider seamless overlap)
const TIERS = {
	high: { nearSpacing: 0.44, farSpacing: 0.94, nearRadius: 52, farRadius: 145, nearCap: 46000, farCap: 56000 },
	balanced: { nearSpacing: 0.50, farSpacing: 1.06, nearRadius: 45, farRadius: 130, nearCap: 34000, farCap: 42000 },
	light: { nearSpacing: 0.62, farSpacing: 1.30, nearRadius: 34, farRadius: 100, nearCap: 18000, farCap: 22000 },
};

// Lightweight multi-blade S-curved grass clump with cross-blade cylindrical normals for silky sunlit highlights
// Zero alpha-discard overdraw; overlapping broad tufts eliminate bald "pincushion" gaps.
function buildGrassTuftGeometry( { blades, segs, spread, widthScale, seed, capacity } ) {

	const rand = mulberry32( seed );
	const pos = [];
	const nor = [];
	const bladeAttr = []; // x: t along blade (0..1), y: per-blade id (0..1), z: cross-blade edge (-1..1)
	const idx = [];

	const knots = [];
	for ( let k = 0; k < segs; k ++ ) knots.push( k / segs );

	for ( let b = 0; b < blades; b ++ ) {

		const ang = ( b / blades ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.72;
		const dist = spread * Math.pow( rand(), 0.62 );
		const ox = Math.cos( ang ) * dist;
		const oz = Math.sin( ang ) * dist;

		// Radial outward splay mixed with random orientation so tufts fill silhouette from every angle
		const leanYaw = ang + ( rand() - 0.5 ) * 1.1;
		const lx = Math.cos( leanYaw ), lz = Math.sin( leanYaw );
		const fx = - lz, fz = lx;

		// Layered heights within each clump: shorter base filler blades + tall gracefully arching outer tips
		const tallBlade = b === 0 || rand() < 0.35;
		const hMul = tallBlade ? 0.84 + 0.38 * rand() : 0.46 + 0.38 * rand();
		const droop = ( 0.24 + 0.48 * rand() ) * ( tallBlade ? 1.15 : 0.82 );
		const halfW0 = ( 0.036 + 0.024 * rand() ) * widthScale;
		const bladeRnd = rand();
		const baseV = pos.length / 3;

		const pushRow = ( t, w ) => {

			// Graceful botanical S-arch: rises firmly then bows delicately outward toward tip
			const arch = droop * Math.pow( t, 1.75 );
			const archX = lx * arch;
			const archZ = lz * arch;
			const y = hMul * ( t - 0.16 * t * t * t );

			// Upward-biased normal that rolls gracefully along the arch
			const ny = 0.68 + 0.26 * t;

			if ( w > 0 ) {

				for ( const side of [ - 1, 1 ] ) {

					// Cross-blade cylindrical normal curl gives realistic silky midrib specular sheen
					const nx = lx * 0.32 + fx * side * 0.44;
					const nz = lz * 0.32 + fz * side * 0.44;
					const nl = Math.hypot( nx, ny, nz ) || 1;
					pos.push( ox + archX + fx * w * side, y, oz + archZ + fz * w * side );
					nor.push( nx / nl, ny / nl, nz / nl );
					bladeAttr.push( t, bladeRnd, side );

				}

			} else {

				const nl = Math.hypot( lx * 0.32, ny, lz * 0.32 ) || 1;
				pos.push( ox + archX, y, oz + archZ );
				nor.push( ( lx * 0.32 ) / nl, ny / nl, ( lz * 0.32 ) / nl );
				bladeAttr.push( t, bladeRnd, 0 );

			}

		};

		for ( const t of knots ) pushRow( t, halfW0 * ( 1 - 0.56 * Math.pow( t, 1.35 ) ) );
		pushRow( 1.0, 0.0 );

		for ( let s = 0; s < segs - 1; s ++ ) {

			const r0 = baseV + s * 2;
			idx.push( r0, r0 + 1, r0 + 2, r0 + 2, r0 + 1, r0 + 3 );

		}
		const tipBase = baseV + ( segs - 1 ) * 2;
		idx.push( tipBase, tipBase + 1, tipBase + 2 );

	}

	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
	geometry.setAttribute( 'aBlade', new Float32BufferAttribute( bladeAttr, 3 ) );
	geometry.setIndex( idx );

	const data = new Float32Array( capacity * GRASS_REC );
	const buffer = new InstancedInterleavedBuffer( data, GRASS_REC );
	geometry.setAttribute( 'aTuft', new InterleavedBufferAttribute( buffer, 4, 0 ) );
	geometry.setAttribute( 'aStyle', new InterleavedBufferAttribute( buffer, 4, 4 ) );
	geometry.instanceCount = 0;

	return { geometry, data, buffer, capacity };

}

const S = srgb;

const GRASS_WGSL = /* wgsl */`
fn grHash21( p: vec2f ) -> f32 {
	var p3 = fract( vec3f( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

fn grNoise( p: vec2f ) -> f32 {
	let i = floor( p );
	let f = fract( p );
	let u = f * f * ( 3.0 - 2.0 * f );
	let a = grHash21( i );
	let b = grHash21( i + vec2f( 1.0, 0.0 ) );
	let c = grHash21( i + vec2f( 0.0, 1.0 ) );
	let d = grHash21( i + vec2f( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}
`;

function createGrassMaterial( { name, sharedModule, terrainGPU, isFar } ) {

	const modules = [ sharedModule ];
	if ( terrainGPU && terrainGPU.sunModulationModule ) modules.push( terrainGPU.sunModulationModule );

	const mat = new Material( {
		name,
		side: 'double',
		roughness: 0.56,
		modules,
		attributes: {
			aBlade: 'vec3f',
			aTuft: 'vec4f',
			aStyle: 'vec4f',
		},
		varyings: {
			vCol: 'vec3f',
			vTip: 'vec3f',
			vT: 'f32',
			vEdge: 'f32',
			vGust: 'f32',
			vKind: 'f32',
		},
		vertex: /* wgsl */`
	let base = v.aTuft.xyz;
	let hScale = v.aTuft.w;
	let yaw = v.aStyle.x * 6.2831853;
	let instTint = v.aStyle.y;
	let kind = v.aStyle.z; // 0 meadow, 1 coastal dune sea-oats, 2 lush forest/riparian shade, 3 wild seed plume, 4 swamp tussock
	let phaseSeed = v.aStyle.w;

	let dist = distance( grassParams.camPos, base );
	${ isFar
		? `let fadeIn = smoothstep( grassParams.nearR - 11.0, grassParams.nearR - 1.5, dist );
	let fadeOut = 1.0 - smoothstep( grassParams.farR * 0.72, grassParams.farR, dist );
	let edge = fadeIn * fadeOut;`
		: `let edge = 1.0 - smoothstep( grassParams.nearR * 0.76, grassParams.nearR, dist );` }

	let dune = clamp( 1.0 - abs( kind - 1.0 ), 0.0, 1.0 );
	let lush = clamp( 1.0 - abs( kind - 2.0 ), 0.0, 1.0 );
	let plume = clamp( 1.0 - abs( kind - 3.0 ), 0.0, 1.0 );
	let swampG = clamp( 1.0 - abs( kind - 4.0 ), 0.0, 1.0 );

	let H = grassParams.bladeH * hScale * edge * ( 1.0 + 0.44 * dune + 0.08 * lush + 0.52 * plume + 0.34 * swampG );
	if ( H < 0.008 ) {
		v.useWorld = true;
		v.worldPos = vec3f( base.x, -9999.0, base.z );
		v.worldNormal = vec3f( 0.0, 1.0, 0.0 );
		o.vCol = vec3f( 0.0 );
		o.vTip = vec3f( 0.0 );
		o.vT = 0.0;
		o.vEdge = 0.0;
		o.vGust = 0.0;
		o.vKind = 0.0;
		return;
	}

	let cy = cos( yaw );
	let sy = sin( yaw );
	let t = v.aBlade.x;
	let bladeR = v.aBlade.y;
	let t2 = t * t;

	var pos = v.position;
	// Subtle distance-width expansion on far tufts prevents sub-pixel shimmer while keeping blades crisp up close
	let widthMul = ( 1.0 - 0.16 * dune + 0.12 * swampG ) * ( ${ isFar ? '1.22' : '1.0' } );
	let rx = pos.x * cy + pos.z * sy;
	let rz = -pos.x * sy + pos.z * cy;
	pos.x = rx * widthMul;
	pos.z = rz * widthMul;
	// Smooth sink-in as edge approaches 0 eliminates hard distance pop
	pos.y = pos.y * H - ( 1.0 - edge ) * 0.08;

	// Dual-octave rolling trade-wind gust field + lively per-blade harmonic flutter
	let wXZ = base.xz + grassParams.worldOffset;
	let wd = grassParams.windDir;
	let perp = vec2f( -wd.y, wd.x );
	let gustA = grNoise( ( wXZ - grassParams.gustOffset ) * 0.028 );
	let gustB = grNoise( ( wXZ - grassParams.gustOffset * 1.38 ) * 0.078 + vec2f( 4.3, -2.9 ) );
	let gust = smoothstep( 0.24, 0.84, gustA * 0.66 + gustB * 0.34 );
	let phase = grassParams.time * ( 1.75 + bladeR * 0.95 ) + dot( wXZ, vec2f( 0.24, 0.17 ) ) + phaseSeed * 6.2831853;
	let osc = sin( phase );
	let flutter = sin( phase * 2.3 + bladeR * 6.283 ) * 0.24;

	let swayAmt = ( 0.14 + grassParams.windAmt * 1.20 ) * H * 0.52 * t2;
	var push = ( wd * ( 0.20 + gust * 1.12 + osc * 0.09 ) + perp * ( osc * 0.08 + flutter * 0.06 ) ) * swayAmt;

	// Gentle interactive parting around the walker/camera when walking through tall grass
	let fromCam = base.xz - grassParams.camPos.xz;
	let camD2 = dot( fromCam, fromCam );
	let camYDiff = abs( grassParams.camPos.y - ( base.y + 1.4 ) );
	if ( camD2 < 2.8 && camD2 > 0.001 && camYDiff < 2.2 ) {
		let part = ( 1.0 - smoothstep( 0.18, 1.65, sqrt( camD2 ) ) ) * ( 1.0 - smoothstep( 0.9, 2.2, camYDiff ) );
		push += normalize( fromCam ) * part * 0.42 * H * t;
	}

	pos.x += push.x;
	pos.z += push.y;
	pos.y -= min( length( push ) * 0.36, H * 0.45 ) * t;

	// Smooth blended upward-curving blade normal (prevents harsh faceting against terrain)
	var nrm = v.normal;
	let nrx = nrm.x * cy + nrm.z * sy;
	let nrz = -nrm.x * sy + nrm.z * cy;
	let bladeN = normalize( vec3f( nrx, nrm.y, nrz ) );
	nrm = normalize( mix( vec3f( 0.0, 1.0, 0.0 ), bladeN, 0.52 ) );

	// Rich ecological botanical palette synchronized seamlessly with TerrainShading's meadow & forest tones
	let macroPatch = grNoise( wXZ * 0.015 );
	let midPatch = grNoise( wXZ * 0.052 + vec2f( 11.7, -6.3 ) );
	let toneMix = macroPatch * 0.58 + midPatch * 0.22 + instTint * 0.20;

	// 0: Wild tropical meadow (deep verdant green to warm sunlit olive-gold patches)
	var baseC = mix( ${ S( 0.11, 0.21, 0.045 ) }, ${ S( 0.23, 0.34, 0.092 ) }, smoothstep( 0.18, 0.78, toneMix ) );
	var tipC = mix( ${ S( 0.28, 0.42, 0.11 ) }, ${ S( 0.48, 0.48, 0.18 ) }, smoothstep( 0.28, 0.85, toneMix ) );
	let sunWarm = smoothstep( 0.54, 0.88, grNoise( wXZ * 0.010 + vec2f( 9.1, 4.7 ) ) * 0.72 + midPatch * 0.28 );
	baseC = mix( baseC, ${ S( 0.32, 0.34, 0.115 ) }, sunWarm * 0.42 );
	tipC = mix( tipC, ${ S( 0.62, 0.54, 0.26 ) }, sunWarm * 0.52 );

	// 2: Shady forest-edge & riparian creek turf (deep velvety jade-emerald)
	let lushBase = mix( ${ S( 0.075, 0.18, 0.042 ) }, ${ S( 0.14, 0.27, 0.068 ) }, instTint );
	let lushTip = mix( ${ S( 0.18, 0.36, 0.085 ) }, ${ S( 0.30, 0.46, 0.125 ) }, instTint );
	baseC = mix( baseC, lushBase, lush * 0.78 );
	tipC = mix( tipC, lushTip, lush * 0.75 );

	// 1: Coastal sea-oats & dune marram grass (sage-olive stem fading to warm champagne-straw tips)
	let duneBase = mix( ${ S( 0.22, 0.27, 0.11 ) }, ${ S( 0.34, 0.35, 0.16 ) }, instTint );
	let duneTip = mix( ${ S( 0.56, 0.51, 0.28 ) }, ${ S( 0.70, 0.63, 0.38 ) }, instTint );
	baseC = mix( baseC, duneBase, dune * 0.85 );
	tipC = mix( tipC, duneTip, dune * 0.92 );

	// 4: Dread swamp / bog tussock grass (deep mossy bog-olive with muted russet-bronze tips)
	let swBase = mix( ${ S( 0.08, 0.13, 0.045 ) }, ${ S( 0.14, 0.20, 0.065 ) }, instTint );
	let swTip = mix( ${ S( 0.24, 0.31, 0.11 ) }, ${ S( 0.42, 0.34, 0.15 ) }, instTint );
	baseC = mix( baseC, swBase, swampG * 0.88 );
	tipC = mix( tipC, swTip, swampG * 0.86 );

	// Per-blade biological variation so individual blades read distinctly up close
	let bladeVar = 0.84 + 0.32 * bladeR;
	baseC *= bladeVar;
	tipC *= bladeVar;

	v.useWorld = true;
	v.worldPos = base + pos;
	v.worldNormal = nrm;
	o.vCol = baseC;
	o.vTip = tipC;
	o.vT = t;
	o.vEdge = abs( v.aBlade.z );
	o.vGust = gust * clamp( grassParams.windAmt * 0.78 + 0.22, 0.0, 1.0 );
	o.vKind = kind;
`,
		surface: /* wgsl */`
	let t = in.vs.vT;
	let plume = clamp( 1.0 - abs( in.vs.vKind - 3.0 ), 0.0, 1.0 );
	let swampG = clamp( 1.0 - abs( in.vs.vKind - 4.0 ), 0.0, 1.0 );

	// Smooth botanical root-to-tip gradient: dark shaded humus base -> lush mid-blade -> sunlit tip
	var alb = mix( in.vs.vCol * 0.74, in.vs.vTip * 0.98, pow( t, 0.85 ) );
	// Subtle translucent central midrib vs slightly brighter blade edges
	alb *= mix( 0.94, 1.06, in.vs.vEdge * smoothstep( 0.15, 0.85, t ) );

	// Wild sunlit flowering panicum / pampas seed plumes on ~8% of meadow tufts
	alb = mix( alb, ${ S( 0.76, 0.69, 0.44 ) }, plume * smoothstep( 0.62, 0.94, t ) * 0.84 );

	// Travelling trade-wind waves catch light on bent blade backs (silvery-olive rolling meadow sheen!)
	let waveSheen = in.vs.vGust * smoothstep( 0.28, 1.0, t );
	alb = mix( alb, alb * vec3f( 1.24, 1.22, 1.04 ) + vec3f( 0.008, 0.009, 0.004 ), waveSheen * 0.52 );

	s.albedo = alb;
	// Silky waxy cuticle toward the blade tips catches grazing sky & sun highlights
	s.roughness = mix( 0.76, 0.40, t ) + swampG * 0.08;
	// Warm backlit chlorophyll subsurface glow when looking toward sun
	s.translucency = alb * vec3f( 1.28, 1.24, 0.46 ) * smoothstep( 0.18, 1.0, t ) * ( 0.46 - swampG * 0.16 );
	// Deep grounded root occlusion gives thick 3D velvety carpet depth
	s.ao = mix( 0.52, 1.0, smoothstep( 0.0, 0.6, t ) );
`,
	} );

	if ( terrainGPU && terrainGPU.sunModulationModule ) {

		mat.defines.MATERIAL_SUN_MODULATION = 1;

	}
	return mat;

}

export class GrassCover {

	constructor( { scene, data, terrainGPU, quality = 'balanced' } ) {

		this.scene = scene;
		this.data = data;
		this.tier = TIERS[ quality ] || TIERS.balanced;

		this.params = new UniformBlock( 'GrassParams', {
			camPos: [ 'vec3f', new Vector3() ],
			windDir: [ 'vec2f', new Vector2( 1, 0 ) ],
			gustOffset: [ 'vec2f', new Vector2() ],
			worldOffset: [ 'vec2f', new Vector2() ],
			time: [ 'f32', 0 ],
			windAmt: [ 'f32', 0.4 ],
			bladeH: [ 'f32', 0.68 ],
			nearR: [ 'f32', this.tier.nearRadius ],
			farR: [ 'f32', this.tier.farRadius ],
		}, { label: 'grassCover' } );
		this._gust = new Vector2();

		const sharedModule = new ShaderModule( {
			name: 'grassShared',
			deps: [ commonModule ],
			uniforms: this.params,
			uniformName: 'grassParams',
			code: GRASS_WGSL,
		} );

		// Tier 1: Near 5-blade overlapping curved-normal clump (15 tris/tuft — super light, rich silky sward!)
		const nearBuilt = buildGrassTuftGeometry( {
			blades: 5, segs: 2, spread: 0.36, widthScale: 1.05, seed: 11, capacity: this.tier.nearCap,
		} );
		const nearMat = createGrassMaterial( { name: 'GrassCoverNear', sharedModule, terrainGPU, isFar: false } );
		const nearMesh = new Mesh( nearBuilt.geometry, nearMat );
		nearMesh.name = 'grassCoverNear';
		nearMesh.frustumCulled = false;
		nearMesh.castShadow = false;
		nearMesh.receiveShadow = true;
		nearMesh.staticVelocity = true;
		nearMesh.visible = false;
		nearMesh.layers.set( LAYERS.OPAQUE );
		scene.add( nearMesh );

		// Tier 2: Far 3-blade broad meadow tuft (9 tris/tuft — seamless wind-swept carpet to 145m!)
		const farBuilt = buildGrassTuftGeometry( {
			blades: 3, segs: 2, spread: 0.56, widthScale: 1.95, seed: 29, capacity: this.tier.farCap,
		} );
		const farMat = createGrassMaterial( { name: 'GrassCoverFar', sharedModule, terrainGPU, isFar: true } );
		const farMesh = new Mesh( farBuilt.geometry, farMat );
		farMesh.name = 'grassCoverFar';
		farMesh.frustumCulled = false;
		farMesh.castShadow = false;
		farMesh.receiveShadow = true;
		farMesh.staticVelocity = true;
		farMesh.visible = false;
		farMesh.layers.set( LAYERS.OPAQUE );
		scene.add( farMesh );

		this.nearLayer = { ...nearBuilt, mesh: nearMesh, n: 0 };
		this.farLayer = { ...farBuilt, mesh: farMesh, n: 0 };

		this.cells = new Map();
		this.queue = [];
		this._ccx = NaN;
		this._ccz = NaN;
		this._ox = NaN;
		this._oz = NaN;
		this._dirty = true;
		this._tick = 0;

	}

	_sampleWindow( lx, lz ) {

		const d = this.data;
		const fx = ( lx - d.origin ) / d.texel;
		const fz = ( lz - d.origin ) / d.texel;
		const i = Math.floor( fx ), j = Math.floor( fz );
		if ( i < 1 || j < 1 || i >= d.res - 1 || j >= d.res - 1 ) return null;
		const k = j * d.res + i;
		const h = d.heightAt( lx, lz );
		if ( h < 0.14 ) return null;

		const body = d.fBody[ k ];
		if ( body >= 2 && h < 0.18 ) return null;
		if ( d.fWet[ k ] > 0 && h < 0.16 ) return null;

		const rock = d.rock[ k ];
		if ( rock > 0.62 ) return null;

		const inv2t = 1 / ( 2 * d.texel );
		const gx = ( d.heights[ k + 1 ] - d.heights[ k - 1 ] ) * inv2t;
		const gz = ( d.heights[ k + d.res ] - d.heights[ k - d.res ] ) * inv2t;
		const slope = Math.hypot( gx, gz );
		if ( slope > 0.95 ) return null;

		return {
			h,
			slope,
			rock,
			sand: d.sand[ k ] / 255,
			gully: d.gully[ k ] / 255,
			fresh: d.fFresh[ k ],
			swamp: d.fSwamp[ k ],
			seaDist: d.fSeaDist ? d.fSeaDist[ k ] : 200,
		};

	}

	_sampleTuft( rx, rz, ox, oz, vx0, vz0, gxIdx, gzIdx ) {

		const s = this._sampleWindow( ox + rx, oz + rz );
		if ( ! s ) return null;

		const vx = vx0 + rx, vz = vz0 + rz;
		const j1 = hashGrid( gxIdx, gzIdx, 3 );
		const j2 = hashGrid( gxIdx, gzIdx, 4 );
		const j3 = hashGrid( gxIdx, gzIdx, 5 );
		const j4 = hashGrid( gxIdx, gzIdx, 6 );

		const rockFade = 1 - sstep( 0.3, 0.62, s.rock );
		const slopeFade = 1 - sstep( 0.55, 0.95, s.slope );
		const greenCover = ( 1 - sstep( 0.20, 0.58, s.sand + ( j1 - 0.5 ) * 0.14 ) ) * rockFade * slopeFade;
		const moisture = Math.max( s.fresh, s.swamp );

		let scale = 0;
		let kind = 0;

		if ( greenCover > 0.04 ) {

			// Sweeping natural meadow variation: soft low patches + lush tall drifting swaths
			const clumping = 0.68 + 0.56 * vnoise2( vx * 0.048, vz * 0.048, 17 ) + 0.20 * vnoise2( vx * 0.19, vz * 0.19, 23 );
			const bankRamp = moisture > 0.15 ? sstep( 0.14, 0.58, s.h ) * 0.88 + 0.26 : sstep( 0.45, 2.2, s.h );
			scale = sstep( 0.04, 0.40, greenCover ) * ( 0.64 + 0.64 * j1 ) * clumping * Math.min( 1.22, bankRamp );

			if ( s.swamp > 0.26 && s.h < 3.4 ) {

				kind = 4; // dark mossy dread-swamp bog tussock grass on hummocks & wetland rims
				scale *= 0.92;

			} else if ( ( s.fresh > 0.22 && s.h < 4.5 ) || ( s.seaDist < 110 && s.h > 1.8 && s.h < 18 ) ) {

				kind = 2; // velvety deep emerald riparian & dense beach-forest understory grass

			} else if ( j4 > 0.915 && greenCover > 0.52 ) {

				kind = 3; // tall sunlit golden panicum flowering meadow plumes

			}

		} else if ( s.sand > 0.18 && s.sand < 0.80 && s.h > 1.15 && rockFade > 0.3 && s.swamp < 0.1 && j4 < 0.24 * ( 1 - Math.abs( s.sand - 0.46 ) * 1.95 ) ) {

			// Wind-swept golden coastal dune sea-oats & marram grass tufting along upper beach berms
			kind = 1;
			scale = ( 0.72 + 0.62 * j1 ) * slopeFade;

		} else {

			return null;

		}

		if ( scale < 0.12 ) return null;
		return [ rx, s.h - 0.04 - s.slope * 0.07, rz, scale, j2, j3, kind, j4 ];

	}

	_generateCell( cx, cz ) {

		const d = this.data, t = this.tier;
		const ox = cx * GRASS_CELL - d.offsetX;
		const oz = cz * GRASS_CELL - d.offsetZ;

		if ( ox + GRASS_CELL < d.origin + 4 || oz + GRASS_CELL < d.origin + 4 || ox > - d.origin - 4 || oz > - d.origin - 4 ) {

			return null;

		}
		let hasLand = false;
		for ( let j = 0; j <= 2 && ! hasLand; j ++ ) {

			for ( let i = 0; i <= 2; i ++ ) {

				if ( d.heightAt( ox + i * ( GRASS_CELL * 0.5 ), oz + j * ( GRASS_CELL * 0.5 ) ) > 0.14 ) {

					hasLand = true;
					break;

				}

			}

		}
		if ( ! hasLand ) return { empty: true };

		const vx0 = cx * GRASS_CELL, vz0 = cz * GRASS_CELL;
		const nearOut = [];
		const farOut = [];

		// Near dense grid
		const nNear = Math.max( 1, Math.round( GRASS_CELL / t.nearSpacing ) );
		const stepNear = GRASS_CELL / nNear;
		for ( let j = 0; j < nNear; j ++ ) {

			const gz = cz * nNear + j;
			for ( let i = 0; i < nNear; i ++ ) {

				const gx = cx * nNear + i;
				const rx = ( i + hashGrid( gx, gz, 1 ) ) * stepNear;
				const rz = ( j + hashGrid( gx, gz, 2 ) ) * stepNear;
				const rec = this._sampleTuft( rx, rz, ox, oz, vx0, vz0, gx, gz );
				if ( rec ) nearOut.push( ...rec );

			}

		}

		// Far lightweight grid
		const nFar = Math.max( 1, Math.round( GRASS_CELL / t.farSpacing ) );
		const stepFar = GRASS_CELL / nFar;
		for ( let j = 0; j < nFar; j ++ ) {

			const gz = cz * nFar + j + 90000;
			for ( let i = 0; i < nFar; i ++ ) {

				const gx = cx * nFar + i + 90000;
				const rx = ( i + hashGrid( gx, gz, 1 ) ) * stepFar;
				const rz = ( j + hashGrid( gx, gz, 2 ) ) * stepFar;
				const rec = this._sampleTuft( rx, rz, ox, oz, vx0, vz0, gx, gz );
				if ( rec ) farOut.push( ...rec );

			}

		}

		if ( ! nearOut.length && ! farOut.length ) return { empty: true };
		return {
			empty: false,
			near: nearOut.length ? new Float32Array( nearOut ) : null,
			far: farOut.length ? new Float32Array( farOut ) : null,
		};

	}

	_put( layer, src, bx, bz ) {

		if ( ! src ) return true;
		const count = src.length / GRASS_REC;
		if ( layer.n + count > layer.capacity ) return false;
		const dst = layer.data;
		const base = layer.n * GRASS_REC;
		dst.set( src, base );
		for ( let i = 0; i < count; i ++ ) {

			dst[ base + i * GRASS_REC ] += bx;
			dst[ base + i * GRASS_REC + 2 ] += bz;

		}
		layer.n += count;
		return true;

	}

	_upload( layer ) {

		layer.geometry.instanceCount = layer.n;
		layer.mesh.visible = layer.n > 0;
		if ( layer.n === 0 ) return;
		if ( Array.isArray( layer.buffer.updateRanges ) ) {

			layer.buffer.updateRanges.length = 0;
			layer.buffer.updateRanges.push( { start: 0, count: layer.n * GRASS_REC } );

		}
		layer.buffer.needsUpdate = true;

	}

	_rebuild( vx, vz ) {

		this._dirty = false;
		const d = this.data, t = this.tier;
		this.nearLayer.n = 0;
		this.farLayer.n = 0;

		const n = Math.ceil( ( t.farRadius + GRASS_CELL ) / GRASS_CELL );
		const active = [];
		for ( let dz = - n; dz <= n; dz ++ ) {

			for ( let dx = - n; dx <= n; dx ++ ) {

				const cx = this._ccx + dx, cz = this._ccz + dz;
				const cell = this.cells.get( cx + ',' + cz );
				if ( ! cell || cell.empty ) continue;
				const dist = Math.hypot( ( cx + 0.5 ) * GRASS_CELL - vx, ( cz + 0.5 ) * GRASS_CELL - vz );
				if ( dist > t.farRadius + GRASS_CELL * 0.75 ) continue;
				active.push( { cell, dist, bx: cx * GRASS_CELL - d.offsetX, bz: cz * GRASS_CELL - d.offsetZ } );

			}

		}
		active.sort( ( a, b ) => a.dist - b.dist );

		const nearCutoff = t.nearRadius + GRASS_CELL * 0.8;
		const farStart = t.nearRadius - GRASS_CELL * 1.45;

		for ( const c of active ) {

			if ( c.dist <= nearCutoff && c.cell.near ) {

				this._put( this.nearLayer, c.cell.near, c.bx, c.bz );

			}
			if ( c.dist >= farStart && c.cell.far ) {

				this._put( this.farLayer, c.cell.far, c.bx, c.bz );

			}

		}

		this._upload( this.nearLayer );
		this._upload( this.farLayer );

	}

	warm( cameraPos, budgetMs = 110 ) {

		this.update( 0, { position: cameraPos }, false, budgetMs );

	}

	update( dt, camera, shifting = false, budgetMs = 1.6 ) {

		const U = this.params.fields;
		U.camPos.value.copy( camera.position );
		const wd = G.windDir.value;
		const ws = G.windSpeed.value;
		U.windDir.value.copy( wd );
		U.windAmt.value = Math.min( 1.35, ws / 11 );
		U.time.value = G.time.value;
		const gustSpd = 0.72 * ws + 1.6;
		this._gust.x = ( this._gust.x + wd.x * gustSpd * dt ) % 10000;
		this._gust.y = ( this._gust.y + wd.y * gustSpd * dt ) % 10000;
		U.gustOffset.value.copy( this._gust );
		U.worldOffset.value.set( this.data.offsetX, this.data.offsetZ );

		if ( shifting ) return;

		const groundH = Math.max( 0, this.data.heightAt( camera.position.x, camera.position.z ) );
		if ( camera.position.y - groundH > this.tier.farRadius + 30 ) {

			this.nearLayer.mesh.visible = false;
			this.farLayer.mesh.visible = false;
			return;

		}

		const d = this.data, t = this.tier;
		const vx = camera.position.x + d.offsetX;
		const vz = camera.position.z + d.offsetZ;
		const ccx = Math.floor( vx / GRASS_CELL );
		const ccz = Math.floor( vz / GRASS_CELL );
		const offsetMoved = d.offsetX !== this._ox || d.offsetZ !== this._oz;

		if ( ccx !== this._ccx || ccz !== this._ccz || offsetMoved ) {

			this._ccx = ccx;
			this._ccz = ccz;
			this._ox = d.offsetX;
			this._oz = d.offsetZ;
			this._dirty = true;

			const n = Math.ceil( ( t.farRadius + GRASS_CELL ) / GRASS_CELL );
			this.queue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * GRASS_CELL > t.farRadius + GRASS_CELL ) continue;
					const key = ( ccx + dx ) + ',' + ( ccz + dz );
					if ( ! this.cells.has( key ) ) this.queue.push( [ ccx + dx, ccz + dz, dx * dx + dz * dz ] );

				}

			}
			this.queue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );

			if ( this.cells.size > 1100 ) {

				for ( const key of this.cells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - ccx ) > n + 5 || Math.abs( z - ccz ) > n + 5 ) this.cells.delete( key );

				}

			}

		}

		const t0 = performance.now();
		while ( this.queue.length && performance.now() - t0 < budgetMs ) {

			const [ cx, cz ] = this.queue.shift();
			const cell = this._generateCell( cx, cz );
			if ( cell ) {

				this.cells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._dirty = true;

			}

		}

		this._tick = ( this._tick + 1 ) & 3;
		if ( this._dirty && ( ! this.queue.length || this._tick === 1 || offsetMoved ) ) {

			this._rebuild( vx, vz );

		} else {

			this.nearLayer.mesh.visible = this.nearLayer.n > 0;
			this.farLayer.mesh.visible = this.farLayer.n > 0;

		}

	}

}
