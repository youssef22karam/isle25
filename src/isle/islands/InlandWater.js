// Inland fresh water: lakes, rivers and wetlands.
//
// island29's generator carves every lake, river and marsh down to sea level,
// so tidewater's ocean sheet floods them — with the open sea's swell, foam
// and blue-water optics. This module gives the three kinds of fresh water
// their own character:
//
//   packHeightsInland( data )  -> Float32Array rgba (h, lake, river, swamp)
//       the terrain height texture, widened to carry a smooth per-texel
//       weight for each kind of inland water. The water shaders read it
//       (terrainInland) to still the surface and change the water's optics.
//   sculptBed( noise, vx, vz, h, body, fresh ) -> h
//       procedural relief for the beds: basins and shoals under lakes,
//       pools, riffles and gravel bars along rivers, hummocks and holes in
//       the wetlands. Fades out at the banks so the shoreline is untouched.
//   INLAND_WGSL — terrainInland() and the inherent optical properties.

// kn body codes: 0 land 1 sea 2 lake 3 river 4 tributary channel 5 swamp 6 estuary
const sstep = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

export function sculptBed( noise, vx, vz, h, body, fresh ) {

	const d = - h;
	if ( d < 0.3 || body < 2 || body > 6 ) return h;
	const fade = sstep( 0.3, 1.6, d ) * sstep( 0.1, 0.55, fresh );
	if ( fade <= 0 ) return h;
	let delta;
	if ( body === 2 ) {

		// lake: broad basins and shoals, then smaller mounds on the shelf
		delta = noise.fbm( vx / 46, vz / 46, 3 ) * 0.34 * Math.min( d, 7 )
			+ noise.fbm( vx / 12 + 3.1, vz / 12 - 7.7, 2 ) * 0.24 * Math.min( d, 2.6 );

	} else if ( body === 5 ) {

		// wetland: hummocks and peat holes, close together
		delta = noise.fbm( vx / 9.5 + 1.7, vz / 9.5 + 4.2, 3 ) * 0.46 * Math.min( d, 1.7 )
			+ noise.fbm( vx / 27 - 5.3, vz / 27 + 2.9, 2 ) * 0.22 * Math.min( d, 1.4 );

	} else {

		// river / channel / estuary: pools and riffles, gravel bars
		delta = noise.fbm( vx / 28 - 2.3, vz / 28 + 6.1, 2 ) * 0.4 * Math.min( d, 3.2 )
			+ noise.fbm( vx / 7.5 + 8.8, vz / 7.5 - 1.4, 2 ) * 0.17 * Math.min( d, 2 );
		if ( body === 6 ) delta *= 0.5;

	}
	return Math.min( h + delta * fade, - 0.14 );

}

// separable box blur (running sum), radius r texels, in place via a scratch row
function boxBlur( src, res, r, tmp ) {

	const w = 1 / ( 2 * r + 1 );
	// horizontal: src -> tmp
	for ( let j = 0; j < res; j ++ ) {

		const o = j * res;
		let s = 0;
		for ( let i = - r; i <= r; i ++ ) s += src[ o + Math.min( res - 1, Math.max( 0, i ) ) ];
		for ( let i = 0; i < res; i ++ ) {

			tmp[ o + i ] = s * w;
			s += src[ o + Math.min( res - 1, i + r + 1 ) ] - src[ o + Math.max( 0, i - r ) ];

		}

	}
	// vertical: tmp -> src
	for ( let i = 0; i < res; i ++ ) {

		let s = 0;
		for ( let j = - r; j <= r; j ++ ) s += tmp[ Math.min( res - 1, Math.max( 0, j ) ) * res + i ];
		for ( let j = 0; j < res; j ++ ) {

			src[ j * res + i ] = s * w;
			s += tmp[ Math.min( res - 1, j + r + 1 ) * res + i ] - tmp[ Math.max( 0, j - r ) * res + i ];

		}

	}

}

let _lake = null, _river = null, _swamp = null, _tmp = null, _packed = null;

export function packHeightsInland( data ) {

	const res = data.res, n = res * res;
	if ( ! _packed || _packed.length !== n * 4 ) {

		_lake = new Float32Array( n );
		_river = new Float32Array( n );
		_swamp = new Float32Array( n );
		_tmp = new Float32Array( n );
		_packed = new Float32Array( n * 4 );

	}
	const body = data.fBody, heights = data.heights;
	let any = false;
	for ( let k = 0; k < n; k ++ ) {

		const b = body ? body[ k ] : 1;
		_lake[ k ] = b === 2 ? 1 : 0;
		_river[ k ] = b === 3 || b === 4 ? 1 : b === 6 ? 0.5 : 0;
		_swamp[ k ] = b === 5 ? 1 : 0;
		if ( b >= 2 ) any = true;

	}
	if ( any ) {

		// the body codes come from 10 m island cells: soften the blocks into
		// smooth weights (two box passes ~ a gaussian, ~14 m wide)
		const r = Math.max( 2, Math.round( 7 / data.texel ) );
		for ( const m of [ _lake, _river, _swamp ] ) { boxBlur( m, res, r, _tmp ); boxBlur( m, res, r, _tmp ); }

	}
	// (a straight bank blurs to 0.5: the gain brings the water right up to
	// the bank to full weight)
	const G = 2.3;
	for ( let k = 0, o = 0; k < n; k ++, o += 4 ) {

		_packed[ o ] = heights[ k ];
		_packed[ o + 1 ] = Math.min( 1, _lake[ k ] * G );
		_packed[ o + 2 ] = Math.min( 1, _river[ k ] * G );
		_packed[ o + 3 ] = Math.min( 1, _swamp[ k ] * G );

	}
	return _packed;

}

// Inherent optical properties (per metre, RGB) of the three fresh waters:
//   lake   — clear, mesotrophic: a little chlorophyll and dissolved organics
//            over pure water. Blue-green to teal, the bed visible for metres.
//   river  — suspended silt and fine organic matter: scatters strongly and
//            takes the blue. Olive-green to khaki, the bed lost below ~1.5 m.
//   swamp  — blackwater: tannins and humic acids absorb blue and green hard,
//            and there is little in suspension. Tea-amber in the shallows,
//            near-black and mirror-like where deep.
export const INLAND_OPTICS = {
	lake: { absorb: [ 0.48, 0.11, 0.16 ], scatter: [ 0.028, 0.042, 0.036 ] },
	river: { absorb: [ 0.48, 0.28, 0.52 ], scatter: [ 0.105, 0.132, 0.072 ] },
	// Rich, moody bayou olive-emerald blackwater: mossy tea-olive in shallows, glassy dark jade-black in sloughs
	swamp: { absorb: [ 1.16, 0.84, 1.76 ], scatter: [ 0.046, 0.072, 0.028 ] },
};

// how much of the open sea's wave field each kind keeps (displacement, slopes)
export const INLAND_CALM = {
	lake: { disp: 0.04, slope: 0.068 },
	river: { disp: 0.085, slope: 0.14 },
	swamp: { disp: 0.008, slope: 0.016 },
};

// how much of its murk each kind keeps for an eye that is IN the water (1 = all of it). The optics above are what
// make each water its colour from the bank; taken whole, a river closes in at three metres and a marsh at two, and
// there is little to be seen of what grows in them. A swimmer's eye is given a clearer water of the same colour.
export const INLAND_DIVE = { lake: 0.85, river: 0.55, swamp: 0.5 };

const v3 = ( a ) => `vec3f( ${ a.map( ( x ) => x.toFixed( 4 ) ).join( ', ' ) } )`;
const O = INLAND_OPTICS, C = INLAND_CALM, D = INLAND_DIVE;

export const INLAND_WGSL = /* wgsl */`
// inland fresh water at world xz: lake, river, swamp weights (0..1) and their sum clamped (w)
fn terrainInland( xz: vec2f ) -> vec4f {
	let res = terrainParams.res;
	let f = ( xz - terrainParams.origin ) / terrainParams.size * res - 0.5;
	let fc = clamp( f, vec2f( 0.0 ), vec2f( res - 1.001 ) );
	let t = fract( fc );
	let ii = vec2i( floor( fc ) );
	let a = textureLoad( terrainHeightTex, ii, 0 ).yzw;
	let b = textureLoad( terrainHeightTex, ii + vec2i( 1, 0 ), 0 ).yzw;
	let c = textureLoad( terrainHeightTex, ii + vec2i( 0, 1 ), 0 ).yzw;
	let d = textureLoad( terrainHeightTex, ii + vec2i( 1, 1 ), 0 ).yzw;
	let m = mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
	let inside = all( xz >= vec2f( terrainParams.origin ) ) && all( xz <= vec2f( terrainParams.origin + terrainParams.size ) );
	let fresh = select( vec3f( 0.0 ), m, inside );
	return vec4f( fresh, clamp( fresh.x + fresh.y + fresh.z, 0.0, 1.0 ) );
}
// fraction of the sea's wave displacement / surface slope kept on inland water
fn terrainInlandKeep( inl: vec4f, lake: f32, river: f32, swamp: f32 ) -> f32 {
	let s = max( inl.x + inl.y + inl.z, 1e-3 );
	return mix( 1.0, ( inl.x * lake + inl.y * river + inl.z * swamp ) / s, inl.w );
}
fn terrainInlandKeepDisp( inl: vec4f ) -> f32 { return terrainInlandKeep( inl, ${ C.lake.disp }, ${ C.river.disp }, ${ C.swamp.disp } ); }
fn terrainInlandKeepSlope( inl: vec4f ) -> f32 { return terrainInlandKeep( inl, ${ C.lake.slope }, ${ C.river.slope }, ${ C.swamp.slope } ); }
// the share of its absorption and scattering inland water keeps for an eye under its surface (INLAND_DIVE)
fn terrainInlandClarity( inl: vec4f ) -> f32 { return terrainInlandKeep( inl, ${ D.lake }, ${ D.river }, ${ D.swamp } ); }
// the water's absorption / scattering, blended from the sea's toward the fresh water's
fn terrainInlandAbsorption( inl: vec4f, sea: vec3f ) -> vec3f {
	let s = max( inl.x + inl.y + inl.z, 1e-3 );
	return mix( sea, ( inl.x * ${ v3( O.lake.absorb ) } + inl.y * ${ v3( O.river.absorb ) } + inl.z * ${ v3( O.swamp.absorb ) } ) / s, inl.w );
}
fn terrainInlandScattering( inl: vec4f, sea: vec3f ) -> vec3f {
	let s = max( inl.x + inl.y + inl.z, 1e-3 );
	return mix( sea, ( inl.x * ${ v3( O.lake.scatter ) } + inl.y * ${ v3( O.river.scatter ) } + inl.z * ${ v3( O.swamp.scatter ) } ) / s, inl.w );
}
`;
// The weights packHeightsInland() last packed: per window texel ( h, lake, river, swamp ) — exactly what the
// GPU's terrainInland() reads — for CPU code that has to agree with the shaders (water/WaterSheets.js: which
// water is over the eye). Null before the first pack.
export function inlandWeights() {
	return _packed;
}
