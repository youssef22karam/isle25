import { ShaderModule, UniformBlock } from '../engine/gpu/Shader.js';
import { ComputeKernel } from '../engine/gpu/Compute.js';
import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';
import { G } from '../engine/render/Frame.js';
import { commonModule } from '../engine/render/wgsl/common.js';
import { Vector2, MathUtils } from '../engine/math/index.js';

// Lightweight, high-visual-fidelity trade-wind cumulus & high cirrus sky system.
//
// Replaces the heavy 3D-volume + 9-pass temporal-reprojection raymarcher with:
//   1. One boot-baked 512x512 mipmapped RGBA8 2D Cloud Atlas (zero 3D textures, zero 3D SDF passes):
//        R: multi-octave Perlin-Worley cumulus dome height profile
//        G: crisp Worley-FBM cauliflower billow & turret detail
//        B: mesoscale trade-wind cloud-street synoptic envelope
//        A: swept upper-air ice-crystal cirrus filaments
//   2. Native-resolution zero-ghosting curved-Earth slab march (12 lightweight 2D-cached steps
//      with 2-tap analytical column self-shadowing, dual-lobe Henyey-Greenstein silver linings,
//      Beer-Powder rim glow, Hillaire multiple scattering, ocean under-bounce, and altitude-true
//      sunset transmittance) evaluated only on visible sky pixels (depth == 0).
//   3. A compact 512x192 equirectangular panorama updated 1/16th per frame for water reflections,
//      environment cubemap IBL, and underwater Snell's window.
//   4. An analytical 128x128 cloud shadow map updated 1/4th per frame (zero raymarching).
//
// Public contract (identical to the original Clouds.js):
//   clouds.coverage (.value), clouds.cirrus (.value), clouds.resolutionScale,
//   clouds.shadowModule -> cloudsShadow( worldXZ: vec2f ) -> f32
//   clouds.module       -> cloudsSample( dir ), cloudsSampleView( dir ),
//                          cloudsSunTransmittance( T ), cloudsShadow( worldXZ )

const PI = Math.PI;
const EARTH_R = 6360000;
const ATLAS_RES = 512;
const TILE_MAIN = 26000; // m, primary cumulus domain period
const TILE_DETAIL = 7900; // m, secondary detuned turret period (breaks repetition across >100 km)
const CIRRUS_TILE = 44000; // m, upper-troposphere cirrus period
const PANO_W = 512, PANO_H = 192;
const PANO_TILE_W = 128, PANO_TILE_H = 48; // 4x4 = 16 tiles (1 tile/frame -> 384 workgroups -> 96 workgroups!)
const SHADOW_RES = 128;
const SHADOW_HALF = SHADOW_RES / 2; // 2x2 = 4 quadrants (1 quadrant/frame)
const AP_DIST = 32000; // m, horizon aerial perspective scale
const SHEAR = 0.14; // downwind lean of cumulus towers per metre of height

const f = ( x ) => {

	const s = String( x );
	return s.includes( '.' ) || s.includes( 'e' ) ? s : s + '.0';

};

// ------------------------------------------------------------ boot-only 2D atlas generator WGSL
const ATLAS_GEN_WGSL = /* wgsl */`
fn caMod2( x: vec2f, y: f32 ) -> vec2f { return x - y * floor( x / y ); }
fn caHash2( p: vec2f ) -> f32 {
	var p3 = fract( vec3f( p.xyx ) * vec3f( 0.1031, 0.1030, 0.0973 ) );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
fn caHash2v( p: vec2f ) -> vec2f {
	return vec2f( caHash2( p ), caHash2( p + vec2f( 37.2, 91.7 ) ) );
}

// Tileable 2D Worley F1 (inverted: 1 at cell feature center, 0 at cell ridges -> plump round billows)
fn caWorley( uv: vec2f, cells: f32 ) -> f32 {
	let q = uv * cells;
	let ip = floor( q );
	let fp = fract( q );
	var d = 1e3;
	for ( var y = -1; y <= 1; y++ ) {
		for ( var x = -1; x <= 1; x++ ) {
			let o = vec2f( f32( x ), f32( y ) );
			let h = caHash2v( caMod2( ip + o, cells ) );
			let diff = o + h - fp;
			d = min( d, dot( diff, diff ) );
		}
	}
	return 1.0 - clamp( sqrt( d ), 0.0, 1.0 );
}

// Tileable 2D gradient noise (-1..1)
fn caGrad( i: vec2f, fr: vec2f, o: vec2f, cells: f32 ) -> f32 {
	let a = caHash2( caMod2( i + o, cells ) ) * ${ f( 2 * PI ) };
	return dot( vec2f( cos( a ), sin( a ) ), fr - o );
}
fn caGnoise( uv: vec2f, cells: f32 ) -> f32 {
	let q = uv * cells;
	let i = floor( q );
	let fr = fract( q );
	let u = fr * fr * fr * ( fr * ( fr * 6.0 - 15.0 ) + 10.0 );
	let a = mix( caGrad( i, fr, vec2f( 0.0, 0.0 ), cells ), caGrad( i, fr, vec2f( 1.0, 0.0 ), cells ), u.x );
	let b = mix( caGrad( i, fr, vec2f( 0.0, 1.0 ), cells ), caGrad( i, fr, vec2f( 1.0, 1.0 ), cells ), u.x );
	return mix( a, b, u.y );
}

fn caFbm( uv: vec2f, cells: f32 ) -> f32 {
	return ( caGnoise( uv, cells ) * 0.52
		+ caGnoise( uv + vec2f( 0.17, 0.43 ), cells * 2.0 ) * 0.28
		+ caGnoise( uv + vec2f( 0.61, 0.29 ), cells * 4.0 ) * 0.13
		+ caGnoise( uv + vec2f( 0.83, 0.71 ), cells * 8.0 ) * 0.07 ) * 1.45 + 0.5;
}

fn caBillowFbm( uv: vec2f, cells: f32 ) -> f32 {
	return caWorley( uv, cells ) * 0.55
		+ caWorley( uv + vec2f( 0.23, 0.51 ), cells * 2.0 ) * 0.30
		+ caWorley( uv + vec2f( 0.67, 0.19 ), cells * 4.0 ) * 0.15;
}
`;

// ------------------------------------------------------------ shared cloud shading WGSL
function buildCloudCoreWGSL( rot ) {

	const c = Math.cos( rot ), s = Math.sin( rot );
	const ha = rot + 0.58;
	const hc = Math.cos( ha ), hs = Math.sin( ha );

	return /* wgsl */`
const CL_EARTH_R: f32 = ${ f( EARTH_R ) };
const CL_AP_DIST: f32 = ${ f( AP_DIST ) };
const CL_C: f32 = ${ f( c ) };
const CL_S: f32 = ${ f( s ) };
const CL_HC: f32 = ${ f( hc ) };
const CL_HS: f32 = ${ f( hs ) };

fn clPhaseHG( cosT: f32, g: f32 ) -> f32 {
	let g2 = g * g;
	return ( ( 1.0 - g2 ) / ${ f( 4 * PI ) } ) / pow( max( 1.0 + g2 - 2.0 * g * cosT, 1e-4 ), 1.5 );
}

// Distance from camera at height camY along rd to spherical shell at altitude H.
fn cloudsShell( camY: f32, rd: vec3f, H: f32 ) -> f32 {
	let b = rd.y * ( camY + CL_EARTH_R );
	let cc = ( camY - H ) * ( camY + H + 2.0 * CL_EARTH_R );
	return - b + sqrt( max( b * b - cc, 0.0 ) );
}

fn clRotMain( v: vec2f ) -> vec2f {
	return vec2f( v.x * CL_C + v.y * CL_S, v.y * CL_C - v.x * CL_S );
}

fn clRotHigh( v: vec2f ) -> vec2f {
	return vec2f( v.x * CL_HC + v.y * CL_HS, v.y * CL_HC - v.x * CL_HS );
}

struct CloudsLight {
	dir: vec3f,
	E: vec3f,
	isMoon: bool,
};

fn cloudsKeyLight( altKm: f32 ) -> CloudsLight {
	var l: CloudsLight;
	l.isMoon = dot( frame.sunDir, atmosphereParams.sunDir ) < 0.9999;
	let sunE = atmosphereSampleTransmittance( 6360.0 + altKm, frame.sunDir.y ) * atmosphereParams.sunIlluminance;
	l.dir = frame.sunDir;
	l.E = select( sunE, frame.sunColor, l.isMoon );
	return l;
}

fn cloudsEarthShadow( light: CloudsLight, alt: f32, pxz: vec2f ) -> f32 {
	let mu = light.dir.y + dot( light.dir.xz, pxz ) / CL_EARTH_R;
	let lit = smoothstep( -0.008, 0.008, mu + sqrt( max( alt, 0.0 ) * ${ f( 2 / EARTH_R ) } ) );
	return select( lit, 1.0, light.isMoon );
}

// Evaluates the 2D cumulus column at world-scrolled xz:
// returns vec3f( columnStrength 0..1, columnTop 0..1, turretDetail 0..1 )
fn clSampleColumn( worldXZ: vec2f, lod: f32 ) -> vec3f {
	let q = clRotMain( worldXZ );
	let a = textureSampleLevel( cloudsAtlasTex, smpLinearRepeat, q / ${ f( TILE_MAIN ) }, lod );
	let b = textureSampleLevel( cloudsAtlasTex, smpLinearRepeat, ( q * vec2f( 0.87, -1.13 ) + vec2f( 4130.0, -2710.0 ) ) / ${ f( TILE_DETAIL ) }, lod + 0.35 );

	let cov = cloudsParams.coverage;
	// Synoptic streets + multi-scale billow domes: fair-weather puffs at low coverage, towering decks at high coverage
	let street = mix( 0.62, a.z * 0.72 + b.z * 0.28, 0.78 );
	let raw = a.x * 0.64 + b.x * 0.36;
	let field = raw * ( 0.68 + 0.56 * street );
	let thr = mix( 0.84, 0.16, pow( clamp( cov, 0.0, 1.0 ), 0.82 ) );
	let span = max( 0.96 - thr, 0.12 );
	let col = sat( ( field - thr ) / span );
	// Crisp threshold on weak scraps so clear sky stays crystal-blue between puffs
	let strength = smoothstep( 0.04, 0.72, col );
	let turret = a.y * 0.55 + b.y * 0.45;
	let topH = pow( strength, 0.56 ) * ( 0.54 + 0.52 * turret ) * mix( 0.65, 1.04, cov );
	return vec3f( strength, clamp( topH, 0.0, 1.0 ), turret );
}

// Local 3D cloud density (0..1) inside the cumulus slab at normalized height hL (0 = bottom, 1 = top)
fn clColumnDensity( col: vec3f, hL: f32 ) -> f32 {
	if ( col.x <= 0.002 || hL <= 0.0 || hL >= col.y + 0.02 ) { return 0.0; }
	// Crisp flat condensation base with slight wispy undulation
	let baseH = ( 1.0 - col.z ) * 0.045;
	let baseRamp = smoothstep( baseH, baseH + 0.055, hL );
	// Rounded cauliflower dome top: turret billows carve luminous lobes into the upper shell
	let relH = sat( hL / max( col.y, 0.06 ) );
	let dome = smoothstep( 1.02, 0.42, relH );
	let erode = ( 1.0 - col.z ) * mix( 0.08, 0.44, smoothstep( 0.18, 0.88, relH ) );
	return sat( ( col.x * baseRamp * dome - erode ) * 2.35 );
}

// Fast 2-tap analytical sun optical depth through the column heightfield (replaces 6-step 3D light march)
fn clSunOpticalDepth( worldXZ: vec2f, hL: f32, slabH: f32, sunDir: vec3f, densHere: f32, lod: f32 ) -> f32 {
	let step1 = 155.0;
	let step2 = 520.0;
	let c1 = clSampleColumn( worldXZ + sunDir.xz * step1, lod + 0.5 );
	let c2 = clSampleColumn( worldXZ + sunDir.xz * step2, lod + 1.0 );
	let h1 = hL + sunDir.y * ( step1 / slabH );
	let h2 = hL + sunDir.y * ( step2 / slabH );
	let d1 = clColumnDensity( c1, h1 ) * sat( ( c1.y - h1 ) * 2.4 + 0.35 );
	let d2 = clColumnDensity( c2, h2 ) * sat( ( c2.y - h2 ) * 2.0 + 0.25 );
	return densHere * 0.22 + d1 * 1.15 + d2 * 1.85;
}

// High-altitude swept cirrus veil (9.2 km curved-Earth shell)
fn clCirrusLayer( rd: vec3f, lodBias: f32 ) -> vec4f {
	let cir = cloudsParams.cirrus;
	if ( cir <= 0.005 || rd.y <= cloudsParams.horizonY ) {
		return vec4f( 0.0, 0.0, 0.0, 1.0 );
	}
	let H = cloudsParams.cirrusAlt;
	let t = cloudsShell( cloudsParams.camY, rd, H );
	if ( t <= 0.0 || t > 110000.0 ) {
		return vec4f( 0.0, 0.0, 0.0, 1.0 );
	}
	let pxz = rd.xz * t;
	let up = normalize( vec3f( pxz.x / CL_EARTH_R, 1.0, pxz.y / CL_EARTH_R ) );
	let mu = max( dot( rd, up ), 0.08 );
	let q = clRotHigh( pxz + cloudsParams.camXZ - cloudsParams.hOffset );
	let distLod = clamp( log2( max( t * 0.00022, 1.0 ) ) + lodBias, 0.0, 5.0 );

	let s1 = textureSampleLevel( cloudsAtlasTex, smpLinearRepeat, q / ${ f( CIRRUS_TILE ) }, distLod );
	let s2 = textureSampleLevel( cloudsAtlasTex, smpLinearRepeat, ( q * vec2f( 1.63, 0.71 ) + vec2f( 8200.0, -5100.0 ) ) / ${ f( CIRRUS_TILE * 1.85 ) }, distLod + 0.5 );

	let patchMask = smoothstep( 0.26, 0.80, s1.z * 0.65 + s2.z * 0.35 );
	let wisps = smoothstep( 0.24, 0.88, s1.w * 0.62 + s2.w * 0.38 );
	let tau = cir * 0.34 * patchMask * wisps * ( 0.65 + 0.35 * cloudsParams.coverage );
	let alpha = ( 1.0 - exp( - tau / max( mu, 0.28 ) ) ) * smoothstep( -0.01, 0.045, rd.y );
	if ( alpha <= 0.001 ) {
		return vec4f( 0.0, 0.0, 0.0, 1.0 );
	}

	let light = cloudsKeyLight( 9.2 );
	let cosT = dot( rd, light.dir );
	let muS = dot( light.dir, up );
	let E = select(
		atmosphereSampleTransmittance( 6360.0 + H * 0.001, muS ) * atmosphereParams.sunIlluminance,
		light.E,
		light.isMoon
	) * cloudsEarthShadow( light, H, pxz );

	// Ice crystal scattering: crisp forward silver peak + subtle 22-degree halo
	let hd = ( acos( clamp( cosT, -1.0, 1.0 ) ) - 0.384 ) / 0.024;
	let halo = exp( - hd * hd ) * 0.045;
	let phase = clPhaseHG( cosT, 0.82 ) * 0.44 + clPhaseHG( cosT, 0.28 ) * 0.34 + clPhaseHG( cosT, -0.18 ) * 0.22 + halo;
	let Ts = exp( - tau * 0.45 / max( muS, 0.12 ) );
	let L = ( E * ( phase * Ts + ( 1.0 - Ts ) * 0.075 ) + frame.skyIrradiance * 0.92 ) * alpha;

	let tr = exp( - t * ${ f( 0.24 / AP_DIST ) } );
	let skyL = atmosphereSkyLuminance( rd );
	return vec4f( L * tr + skyL * alpha * ( 1.0 - tr ), 1.0 - alpha );
}

// Unified lightweight cumulus + cirrus integrator along ray rd.
fn clIntegrateSky( rd: vec3f, steps: i32, lodBias: f32 ) -> vec4f {
	if ( rd.y <= cloudsParams.horizonY ) {
		return vec4f( 0.0, 0.0, 0.0, 1.0 );
	}
	let high = clCirrusLayer( rd, lodBias );
	if ( cloudsParams.coverage <= 0.008 ) {
		return high;
	}

	let camY = cloudsParams.camY;
	let bot = cloudsParams.bottom;
	let top = cloudsParams.top;
	let slabH = top - bot;
	let t0 = max( cloudsShell( camY, rd, bot ), 0.0 );
	let t1 = min( cloudsShell( camY, rd, top ), 46000.0 );
	if ( t1 <= t0 ) {
		return high;
	}

	let light = cloudsKeyLight( ( bot + top ) * 0.0005 );
	let sunDir = light.dir;
	let cosT = dot( rd, sunDir );

	// Dual-lobe droplet phase + silver lining + diffuse multiple-scattering lobe
	let phSingle = clPhaseHG( cosT, 0.78 ) * 0.80 + clPhaseHG( cosT, -0.22 ) * 0.20;
	let phMS1 = clPhaseHG( cosT, 0.36 ) * 0.82 + clPhaseHG( cosT, -0.08 ) * 0.18;
	let phMS2 = ${ f( 0.22 / ( 4 * PI ) ) };
	let powderView = sat( cosT * -0.45 + 0.65 );

	// Tropical turquoise-warm sea bounce onto flat cloud bases + sky dome ambient
	let seaBounce = frame.sunColor * vec3f( 0.78, 0.94, 1.02 ) * ( max( sunDir.y, 0.0 ) * 0.013 + 0.0025 )
		+ frame.skyIrradiance * vec3f( 0.34, 0.46, 0.56 ) * 0.22;

	let invSteps = 1.0 / f32( steps );
	let ds = ( t1 - t0 ) * invSteps;
	// Gentle step extinction normalization so grazing horizon rays stay soft and creamy, never harsh
	let extScale = cloudsParams.densityScale * 0.58;

	var L = vec3f( 0.0 );
	var T = 1.0;
	var opac = 0.0;

	for ( var i = 0; i < 16; i++ ) {
		if ( i >= steps || T < 0.018 ) { break; }
		let frac = ( f32( i ) + 0.5 ) * invSteps;
		let t = t0 + ( t1 - t0 ) * frac;
		let pr = vec3f( rd.x * t, camY + rd.y * t, rd.z * t );
		let alt = pr.y + dot( pr.xz, pr.xz ) / ${ f( 2 * EARTH_R ) };
		let hL = sat( ( alt - bot ) / slabH );

		// Downwind trade-wind shear
		let lean = max( alt - bot, 0.0 ) * ${ f( SHEAR ) };
		let wxz = pr.xz - cloudsParams.windN * lean + cloudsParams.nOrigin;
		let mip = clamp( log2( max( t * 0.00032, 1.0 ) ) + lodBias, 0.0, 4.5 );

		let col = clSampleColumn( wxz, mip );
		let dens = clColumnDensity( col, hL );

		if ( dens > 0.003 ) {
			let tauSun = clSunOpticalDepth( wxz, hL, slabH, sunDir, dens, mip );
			let relH = sat( hL / max( col.y, 0.08 ) );

			// Multi-scattering sun energy (bright sunlit cauliflower tops, luminous silver rims, soft shaded cores)
			let direct = phSingle * exp( - tauSun * 2.1 );
			let ms = ( phMS1 * 0.78 * exp( - tauSun * 0.55 ) + phMS2 * 2.9 / ( 1.0 + tauSun * 0.42 ) )
				* mix( 0.42, 1.06, smoothstep( 0.04, 0.62, relH ) );
			let powder = mix( 1.0, 1.0 - 0.52 * exp( - dens * 4.2 ), powderView ) * mix( 0.72, 1.05, relH );
			let earthVis = cloudsEarthShadow( light, alt, pr.xz );

			// Sky ambient gradient: cool slate-azure in shaded bases, bright sky-lit crowns
			let skyOcc = mix( 0.44, 1.04, sqrt( relH ) ) * ( 0.68 + 0.38 * col.z );
			let ambCol = frame.skyIrradiance * mix( vec3f( 0.58, 0.66, 0.78 ), vec3f( 1.04, 1.03, 1.02 ), relH ) * skyOcc;

			let S = light.E * ( ( direct + ms ) * powder * earthVis )
				+ ambCol
				+ seaBounce * ( 1.0 - relH ) * ( 0.6 + 0.4 * ( 1.0 - dens ) );

			let sig = dens * extScale;
			let Tstep = exp( - sig * ds );
			let tap = exp( - t / CL_AP_DIST );
			let dT = T * ( 1.0 - Tstep );
			L += S * dT * tap;
			opac += dT * tap;
			T *= Tstep;
		}
	}

	let Tc = sat( ( T - 0.018 ) / 0.982 );
	let haze = max( 1.0 - Tc - opac, 0.0 );
	let lowL = L + atmosphereSkyLuminance( rd ) * haze;

	// Composite low cumulus in front of high cirrus: out = low + high * low.T
	return vec4f( lowL + high.rgb * Tc, Tc * high.a );
}
`;

}

export class Clouds {

	constructor( renderer, atmosphere ) {

		this.renderer = renderer;
		this.atmosphere = atmosphere;

		const wind0 = new Vector2().copy( G.windDir.value ).normalize().multiplyScalar( 11 );
		this.params = new UniformBlock( 'CloudsParams', {
			coverage: [ 'f32', 0.45 ],
			densityScale: [ 'f32', 0.055 ],
			bottom: [ 'f32', 860 ],
			top: [ 'f32', 2450 ],
			wind: [ 'vec2f', wind0 ],
			offset: [ 'vec2f', new Vector2() ],
			shadowCenter: [ 'vec2f', new Vector2() ],
			shadowSize: [ 'f32', 8000 ],
			shadowStrength: [ 'f32', 0.78 ],
			cirrus: [ 'f32', 0.5 ],
			cirrusAlt: [ 'f32', 9200 ],
			camY: [ 'f32', 2 ],
			horizonY: [ 'f32', - 0.005 ],
			nOrigin: [ 'vec2f', new Vector2() ],
			camXZ: [ 'vec2f', new Vector2() ],
			hOffset: [ 'vec2f', new Vector2() ],
			windN: [ 'vec2f', new Vector2( 1, 0 ) ],
			panoOrigin: [ 'vec2f', new Vector2( 0, 0 ) ],
			shadowQuad: [ 'vec2f', new Vector2( 0, 0 ) ],
		}, { label: 'clouds' } );

		const U = this.params.fields;
		this.coverage = U.coverage;
		this.densityScale = U.densityScale;
		this.bottom = U.bottom;
		this.top = U.top;
		this.wind = U.wind;
		this.offset = U.offset;
		this.shadowCenter = U.shadowCenter;
		this.shadowSize = U.shadowSize;
		this.shadowStrength = U.shadowStrength;
		this.cirrus = U.cirrus;
		this.cirrusAlt = U.cirrusAlt;
		this.camY = U.camY;
		this.horizonY = U.horizonY;
		this.nOrigin = U.nOrigin;
		this.camXZ = U.camXZ;
		this.hOffset = U.hOffset;
		this.windN = U.windN;
		this.panoOrigin = U.panoOrigin;
		this.shadowQuad = U.shadowQuad;

		this.resolutionScale = 1;
		this.outputSize = null;
		this._rot = Math.atan2( wind0.y, wind0.x );
		this._offsetW = new Vector2();
		this._offsetH = new Vector2();
		this._frame = 0;
		this._warmed = false;

		this._makeTextures();
		this._buildModules();
		this._buildKernels();
		this._bakeAtlas();

	}

	_makeTextures() {

		this.atlasTex = new Texture( {
			label: 'cloudAtlas2D',
			width: ATLAS_RES,
			height: ATLAS_RES,
			format: 'rgba8unorm',
			mips: true,
			usage: [ 'sample', 'storage', 'render' ],
		} );
		this.panorama = new Texture( {
			label: 'cloudPanorama',
			width: PANO_W,
			height: PANO_H,
			format: 'rgba16float',
			usage: [ 'sample', 'storage' ],
		} );
		this.shadowMap = new Texture( {
			label: 'cloudShadow',
			width: SHADOW_RES,
			height: SHADOW_RES,
			format: 'rgba16float',
			usage: [ 'sample', 'storage' ],
		} );

	}

	_buildModules() {

		const atmo = this.atmosphere;
		this.coreModule = new ShaderModule( {
			name: 'cloudsCore',
			deps: [ commonModule, atmo.module ],
			uniforms: this.params,
			uniformName: 'cloudsParams',
			bindings: {
				cloudsAtlasTex: { texture: this.atlasTex },
			},
			code: buildCloudCoreWGSL( this._rot ),
		} );

		// Shadow-only module (1 texture, manual bilinear via textureLoad -> zero extra sampler slots!)
		this.shadowModule = new ShaderModule( {
			name: 'cloudsShadow',
			deps: [ commonModule ],
			uniforms: this.params,
			uniformName: 'cloudsParams',
			bindings: { cloudsShadowMap: { texture: this.shadowMap } },
			code: /* wgsl */`
fn cloudsShadowTap( i: vec2i ) -> f32 {
	return textureLoad( cloudsShadowMap, clamp( i, vec2i( 0 ), vec2i( ${ SHADOW_RES - 1 } ) ), 0 ).x;
}
fn cloudsShadow( worldXZ: vec2f ) -> f32 {
	let uv = ( worldXZ - cloudsParams.shadowCenter ) / cloudsParams.shadowSize + 0.5;
	let st = uv * ${ f( SHADOW_RES ) } - 0.5;
	let i0 = vec2i( floor( st ) );
	let fr = fract( st );
	let s = mix(
		mix( cloudsShadowTap( i0 ), cloudsShadowTap( i0 + vec2i( 1, 0 ) ), fr.x ),
		mix( cloudsShadowTap( i0 + vec2i( 0, 1 ) ), cloudsShadowTap( i0 + vec2i( 1, 1 ) ), fr.x ),
		fr.y
	);
	let e = abs( uv - 0.5 );
	let inside = smoothstep( 0.5, 0.40, max( e.x, e.y ) );
	return mix( 1.0, s, cloudsParams.shadowStrength * inside );
}
`,
		} );

		// Public module consumed by Sky, WaterMaterial, Environment, Breakers, Spray, GroundBounce, UnderwaterLighting
		this.module = new ShaderModule( {
			name: 'clouds',
			deps: [ commonModule, this.coreModule, this.shadowModule ],
			uniforms: this.params,
			uniformName: 'cloudsParams',
			bindings: {
				cloudsPanorama: { texture: this.panorama },
			},
			code: /* wgsl */`
fn cloudsSample( dir: vec3f ) -> vec4f {
	let az = atan2( dir.z, dir.x );
	let u = fract( az / ${ f( 2 * PI ) } );
	let elev = - acos( clamp( dir.y, -1.0, 1.0 ) ) + ${ f( PI / 2 ) };
	let t = clamp( ( elev + ${ f( ( 4 / 180 ) * PI ) } ) / ${ f( ( 94 / 180 ) * PI ) }, 0.0, 1.0 );
	let v = sqrt( t );
	let s = textureSampleLevel( cloudsPanorama, smpLinearRepeat, vec2f( u, v ), 0.0 );
	let below = smoothstep( -0.07, -0.025, dir.y );
	return vec4f( s.rgb * below, mix( 1.0, s.a, below ) );
}

fn cloudsSunTransmittance( T: f32 ) -> f32 {
	return T * smoothstep( 0.008, 0.06, T );
}

// Crisp, native-resolution volumetric evaluation on visible sky pixels (depth == 0)
fn cloudsSampleView( dir: vec3f ) -> vec4f {
	let c = clIntegrateSky( dir, 12, 0.0 );
	let above = smoothstep( -0.055, -0.02, dir.y );
	return vec4f( c.rgb * above, mix( 1.0, min( c.a, 1.0 ), above ) );
}
`,
		} );

	}

	_buildKernels() {

		const atlasNoise = new ShaderModule( { name: 'cloudsAtlasNoise', deps: [ commonModule ], code: ATLAS_GEN_WGSL } );
		const MAIN = '@compute @workgroup_size( WG_X, WG_Y, WG_Z ) fn main( @builtin( global_invocation_id ) gid: vec3u )';

		this._atlasKernel = new ComputeKernel( {
			label: 'Cloud Atlas Bake',
			modules: [ atlasNoise ],
			bindings: { outTex: { storageTexture: this.atlasTex } },
			workgroupSize: [ 8, 8, 1 ],
			code: /* wgsl */`${ MAIN } {
	if ( gid.x >= ${ ATLAS_RES }u || gid.y >= ${ ATLAS_RES }u ) { return; }
	let uv = ( vec2f( gid.xy ) + 0.5 ) / ${ f( ATLAS_RES ) };

	// R: Perlin-Worley cumulus dome profile (plump billowing clusters with clean valleys)
	let wBase = caBillowFbm( uv, 5.0 );
	let pBase = caFbm( uv + vec2f( 0.31, 0.17 ), 4.0 );
	let dome = sat( mix( wBase, 1.0, sat( pBase ) * 0.46 ) * 1.18 - 0.14 );

	// G: Fine cauliflower turret & edge sculpture
	let turret = sat( caBillowFbm( uv + vec2f( 0.53, 0.79 ), 12.0 ) * 0.72 + caWorley( uv + vec2f( 0.11, 0.63 ), 24.0 ) * 0.28 );

	// B: Mesoscale trade-wind cloud streets (elongated along X in wind space)
	let streetNoise = caFbm( vec2f( uv.x, uv.y * 2.0 ) + vec2f( 0.41, 0.83 ), 3.0 );
	let patches = caFbm( uv + vec2f( 0.73, 0.29 ), 2.0 );
	let street = sat( streetNoise * 0.62 + patches * 0.38 );

	// A: Swept cirrus ice-crystal mare's-tail filaments (curved by cross-wind shear)
	let bend = ( caFbm( uv + vec2f( 0.19, 0.61 ), 2.0 ) - 0.5 ) * 0.22;
	let fibUV = vec2f( uv.x, fract( uv.y + bend ) );
	let streakA = caGnoise( vec2f( fibUV.x * 1.0, fibUV.y * 6.0 ), 4.0 ) * 0.5 + 0.5;
	let streakB = caGnoise( vec2f( fibUV.x * 1.0 + 0.37, fibUV.y * 8.0 ), 7.0 ) * 0.5 + 0.5;
	let veil = caFbm( uv + vec2f( 0.89, 0.13 ), 3.0 );
	let cirrus = sat( ( streakA * 0.58 + streakB * 0.42 ) * ( 0.45 + 0.75 * veil ) );

	textureStore( outTex, gid.xy, vec4f( dome, turret, street, cirrus ) );
}`,
		} );

		// Progressive panorama kernel (6-step fast sky dome for water reflections & environment IBL)
		this._panoKernel = new ComputeKernel( {
			label: 'Cloud Panorama Tile',
			modules: [ this.coreModule ],
			bindings: { outTex: { storageTexture: this.panorama } },
			workgroupSize: [ 8, 8, 1 ],
			code: /* wgsl */`${ MAIN } {
	let px = vec2u( cloudsParams.panoOrigin ) + gid.xy;
	if ( px.x >= ${ PANO_W }u || px.y >= ${ PANO_H }u ) { return; }
	let u = ( f32( px.x ) + 0.5 ) / ${ f( PANO_W ) };
	let v = ( f32( px.y ) + 0.5 ) / ${ f( PANO_H ) };
	let az = u * ${ f( 2 * PI ) } - ${ f( PI ) };
	let elev = v * v * ${ f( ( 94 / 180 ) * PI ) } - ${ f( ( 4 / 180 ) * PI ) };
	let ce = cos( elev );
	let rd = vec3f( ce * cos( az ), sin( elev ), ce * sin( az ) );
	let c = clIntegrateSky( rd, 6, 1.0 );
	textureStore( outTex, px, c );
}`,
		} );

		// Analytical cloud-shadow kernel (zero raymarching: projects ground point along sunDir to cloud slab)
		this._shadowKernel = new ComputeKernel( {
			label: 'Cloud Shadow Map',
			modules: [ this.coreModule ],
			bindings: { outTex: { storageTexture: this.shadowMap } },
			workgroupSize: [ 8, 8, 1 ],
			code: /* wgsl */`${ MAIN } {
	let px = vec2u( cloudsParams.shadowQuad ) + gid.xy;
	if ( px.x >= ${ SHADOW_RES }u || px.y >= ${ SHADOW_RES }u ) { return; }
	let uv = ( vec2f( px ) + 0.5 ) / ${ f( SHADOW_RES ) } - 0.5;
	let worldXZ = cloudsParams.shadowCenter + uv * cloudsParams.shadowSize;

	let sunDir = frame.sunDir;
	if ( cloudsParams.coverage <= 0.008 || sunDir.y <= 0.02 ) {
		textureStore( outTex, px, vec4f( 1.0, 0.0, 0.0, 1.0 ) );
		return;
	}

	let midAlt = ( cloudsParams.bottom + cloudsParams.top ) * 0.44;
	let proj = worldXZ - cloudsParams.camXZ + sunDir.xz * ( midAlt / max( sunDir.y, 0.14 ) );
	let lean = ( midAlt - cloudsParams.bottom ) * ${ f( SHEAR ) };
	let wxz = proj - cloudsParams.windN * lean + cloudsParams.nOrigin;

	let col = clSampleColumn( wxz, 1.5 );
	let optical = col.x * col.y * 2.6;
	let trans = mix( 1.0, exp( - optical ), smoothstep( 0.02, 0.14, sunDir.y ) );
	textureStore( outTex, px, vec4f( clamp( trans, 0.18, 1.0 ), 0.0, 0.0, 1.0 ) );
}`,
		} );

	}

	_bakeAtlas() {

		this._atlasKernel.dispatch( [ ATLAS_RES / 8, ATLAS_RES / 8, 1 ] );
		generateMipmaps( this.atlasTex );

	}

	update( dt, camera ) {

		// Sync cloud drift gently with live global wind direction & speed
		const liveWind = G.windDir.value;
		const liveSpeed = MathUtils.clamp( G.windSpeed.value * 1.15 + 3.0, 4.0, 26.0 );
		this.wind.value.set( liveWind.x * liveSpeed, liveWind.y * liveSpeed );

		const w = this.wind.value;
		const wLen = w.length();
		if ( wLen > 1e-4 ) this.windN.value.set( w.x / wLen, w.y / wLen );

		// Advance cloud drift (wrapped cleanly at large period to preserve float32 precision)
		const WRAP = TILE_MAIN * TILE_DETAIL;
		this._offsetW.x = ( this._offsetW.x + w.x * dt ) % WRAP;
		this._offsetW.y = ( this._offsetW.y + w.y * dt ) % WRAP;
		this.offset.value.copy( this._offsetW );

		// High-altitude cirrus drifts faster along veered upper-troposphere wind
		const ha = this._rot + 0.58;
		const hSpeed = Math.max( wLen * 1.85, 16 );
		this._offsetH.x = ( this._offsetH.x + Math.cos( ha ) * hSpeed * dt ) % ( CIRRUS_TILE * 4 );
		this._offsetH.y = ( this._offsetH.y + Math.sin( ha ) * hSpeed * dt ) % ( CIRRUS_TILE * 4 );
		this.hOffset.value.copy( this._offsetH );

		const cp = camera.position;
		const camY = Math.max( cp.y, 1.0 );
		this.camY.value = camY;
		this.horizonY.value = - Math.sqrt( 2 * camY / EARTH_R ) - 0.015;
		this.camXZ.value.set( cp.x, cp.z );
		this.nOrigin.value.set( cp.x - this._offsetW.x, cp.z - this._offsetW.y );
		this.shadowCenter.value.set( cp.x, cp.z );

		if ( ! this._warmed ) {

			this._warmed = true;
			this.panoOrigin.value.set( 0, 0 );
			this._panoKernel.dispatch( [ PANO_W / 8, PANO_H / 8, 1 ] );
			this.shadowQuad.value.set( 0, 0 );
			this._shadowKernel.dispatch( [ SHADOW_RES / 8, SHADOW_RES / 8, 1 ] );
			this._frame = 1;
			return;

		}

		// Progressive 1/16th panorama tile update (only 16 x 6 workgroups per frame!)
		const tileIdx = this._frame & 15;
		const tx = ( tileIdx & 3 ) * PANO_TILE_W;
		const ty = ( tileIdx >> 2 ) * PANO_TILE_H;
		this.panoOrigin.value.set( tx, ty );
		this._panoKernel.dispatch( [ PANO_TILE_W / 8, PANO_TILE_H / 8, 1 ] );

		// Progressive 1/4th cloud shadow quadrant update (only 8 x 8 workgroups per frame!)
		const qIdx = this._frame & 3;
		this.shadowQuad.value.set( ( qIdx & 1 ) * SHADOW_HALF, ( qIdx >> 1 ) * SHADOW_HALF );
		this._shadowKernel.dispatch( [ SHADOW_HALF / 8, SHADOW_HALF / 8, 1 ] );

		this._frame ++;

	}

}
