import { Vector2, Vector3, Euler, Quaternion, Color, Mesh } from '../engine/index.js';
import { SRGBColorSpace } from '../engine/math/index.js';
import { ShaderModule, UniformBlock, Material, commonModule } from '../engine/webgpu.js';
import { G } from '../core/Globals.js';
import { LAYERS } from '../core/SceneRenderer.js';
import { Noise2D } from '../util/Noise.js';
import { sampleIslandField, sampleIslandCode, seaDistance } from '../islands/IslandGen.js';
import {
	mulberry32, createPalmFrondTexture, createFernFrondTexture, createLeafClusterTexture,
	createCypressFoliageTexture, createBananaLeafTexture, createSpanishMossTexture, leanTree,
} from './FloraTextures.js';
import {
	FLORA_RECORD, createInstancedFlora, palmLeanOf,
	buildPalm, buildTreeFern, buildBroadleaf, buildTropicalBanana,
	buildMangrove, buildBaldCypress, buildSpanishMoss,
	buildShrub, buildFern, buildCalamites, buildSedge,
	buildReedStand, buildLilyPadCluster, buildCypressKnees,
	buildDeadSnag, buildFallenLog, buildBoulder, buildCoconut,
} from './FloraGeometry.js';

const TAU = Math.PI * 2;
const MACRO_CELL = 64; // m, canopy & landmark trees
const MICRO_CELL = 24; // m, understory, swamp props, lily pads, boulders

const sstep = ( a, b, x ) => {

	const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};

function hashCell( cx, cz, salt ) {

	let h = ( Math.imul( cx | 0, 73856093 ) ^ Math.imul( cz | 0, 19349663 ) ^ Math.imul( salt | 0, 83492791 ) ) >>> 0;
	h = Math.imul( h ^ ( h >>> 15 ), 2246822507 );
	h = Math.imul( h ^ ( h >>> 13 ), 3266489909 );
	return ( h ^ ( h >>> 16 ) ) >>> 0;

}

const TIERS = {
	high: {
		macroRadius: 880, nearTree: 190, microRadius: 195, nearUnder: 76, density: 1.0,
		cap: {
			palmNear: 1200, palmFar: 4800,
			treefernNear: 840, treefernFar: 3520,
			broadleafNear: 1620, broadleafFar: 7600,
			bananaNear: 950, bananaFar: 3120,
			mangroveNear: 980, mangroveFar: 3640,
			cypressNear: 600, cypressFar: 2400,
			mossNear: 850,
			snagNear: 260, snagFar: 900,
			shrubNear: 3520, shrubFar: 7820,
			fernNear: 3900, fernFar: 7360,
			sedgeNear: 2200, sedgeFar: 5200,
			reedNear: 1800, reedFar: 3400,
			lilyNear: 1400, lilyFar: 2600,
			calamites: 1400, knees: 1400, log: 650, boulder: 2470, coconut: 1000,
		},
	},
	balanced: {
		macroRadius: 760, nearTree: 160, microRadius: 165, nearUnder: 62, density: 0.88,
		cap: {
			palmNear: 950, palmFar: 3600,
			treefernNear: 630, treefernFar: 2720,
			broadleafNear: 1220, broadleafFar: 5800,
			bananaNear: 720, bananaFar: 2340,
			mangroveNear: 750, mangroveFar: 2860,
			cypressNear: 460, cypressFar: 1850,
			mossNear: 640,
			snagNear: 200, snagFar: 700,
			shrubNear: 2640, shrubFar: 5950,
			fernNear: 3000, fernFar: 5600,
			sedgeNear: 1700, sedgeFar: 3900,
			reedNear: 1400, reedFar: 2600,
			lilyNear: 1050, lilyFar: 1950,
			calamites: 1050, knees: 1050, log: 500, boulder: 1870, coconut: 750,
		},
	},
	light: {
		macroRadius: 560, nearTree: 120, microRadius: 122, nearUnder: 46, density: 0.68,
		cap: {
			palmNear: 550, palmFar: 2200,
			treefernNear: 390, treefernFar: 1680,
			broadleafNear: 720, broadleafFar: 3400,
			bananaNear: 420, bananaFar: 1430,
			mangroveNear: 470, mangroveFar: 1760,
			cypressNear: 290, cypressFar: 1150,
			mossNear: 360,
			snagNear: 120, snagFar: 420,
			shrubNear: 1520, shrubFar: 3570,
			fernNear: 1720, fernFar: 3360,
			sedgeNear: 1000, sedgeFar: 2400,
			reedNear: 850, reedFar: 1600,
			lilyNear: 620, lilyFar: 1200,
			calamites: 650, knees: 650, log: 320, boulder: 1170, coconut: 450,
		},
	},
};

const FLORA_WGSL = /* wgsl */`
fn floraQuatRotate( q: vec4f, v: vec3f ) -> vec3f {
	let t = 2.0 * cross( q.xyz, v );
	return v + q.w * t + cross( q.xyz, t );
}

fn floraHash21( p: vec2f ) -> f32 {
	var p3 = fract( vec3f( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

fn floraVnoise( p: vec2f ) -> f32 {
	let i = floor( p );
	let f = fract( p );
	let u = f * f * ( 3.0 - 2.0 * f );
	let a = floraHash21( i );
	let b = floraHash21( i + vec2f( 1.0, 0.0 ) );
	let c = floraHash21( i + vec2f( 0.0, 1.0 ) );
	let d = floraHash21( i + vec2f( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

fn floraHash31( p: vec3f ) -> f32 {
	var p3 = fract( p * 0.1031 );
	p3 += dot( p3, p3.zyx + 31.32 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

fn floraNoise3( p: vec3f ) -> f32 {
	let i = floor( p );
	let f = fract( p );
	let u = f * f * ( 3.0 - 2.0 * f );
	let n000 = floraHash31( i );
	let n100 = floraHash31( i + vec3f( 1.0, 0.0, 0.0 ) );
	let n010 = floraHash31( i + vec3f( 0.0, 1.0, 0.0 ) );
	let n110 = floraHash31( i + vec3f( 1.0, 1.0, 0.0 ) );
	let n001 = floraHash31( i + vec3f( 0.0, 0.0, 1.0 ) );
	let n101 = floraHash31( i + vec3f( 1.0, 0.0, 1.0 ) );
	let n011 = floraHash31( i + vec3f( 0.0, 1.0, 1.0 ) );
	let n111 = floraHash31( i + vec3f( 1.0, 1.0, 1.0 ) );
	return mix( mix( mix( n000, n100, u.x ), mix( n010, n110, u.x ), u.y ), mix( mix( n001, n101, u.x ), mix( n011, n111, u.x ), u.y ), u.z );
}
`;

function createFloraMaterial( {
	name, mapTex, sharedModule, terrainGPU, fadeDist,
	alphaTest = 0.36, leafRough = 0.50, transMul = 0.36, glossy = false, isMoss = false, isLily = false,
} ) {

	const hasMap = !! mapTex;
	const bindings = hasMap ? { floraTex: { texture: mapTex } } : {};
	const texModule = hasMap ? new ShaderModule( {
		name: name + 'Tex',
		deps: [ commonModule ],
		bindings,
		code: `fn sampleFloraMap( uv: vec2f, gx: vec2f, gy: vec2f ) -> vec4f { return textureSampleGrad( floraTex, smpLinearClamp, clamp( uv, vec2f( 0.004 ), vec2f( 0.996 ) ), gx, gy ); }`,
	} ) : null;

	const modules = [ sharedModule ];
	if ( texModule ) modules.push( texModule );
	if ( terrainGPU && terrainGPU.sunModulationModule ) modules.push( terrainGPU.sunModulationModule );

	const mat = new Material( {
		name,
		side: 'double',
		vertexColors: true,
		roughness: 0.72,
		alphaTest: hasMap ? alphaTest : 0,
		modules,
		uniforms: {
			fadeDist: [ 'f32', fadeDist ],
		},
		attributes: {
			aFlora: 'vec4f',
			aPosScale: 'vec4f',
			aQuat: 'vec4f',
			aColorScale: 'vec4f',
		},
		varyings: {
			vTint: 'vec3f',
			vLift: 'f32',
			vWorldY: 'f32',
			vIsBark: 'f32',
			vRockP: 'vec3f',
			vRockN: 'vec3f',
			vMossy: 'f32',
		},
		vertex: /* wgsl */`
	let root = v.aPosScale.xyz;
	let scaleY = v.aPosScale.w;
	let scaleXZ = v.aColorScale.w;
	let dist = distance( floraParams.camPos, root );
	let fade = 1.0 - smoothstep( mat.fadeDist * 0.78, mat.fadeDist, dist );
	if ( fade <= 0.002 ) {
		v.useWorld = true;
		v.worldPos = vec3f( root.x, -9999.0, root.z );
		v.worldNormal = vec3f( 0.0, 1.0, 0.0 );
		o.vTint = vec3f( 0.0 );
		o.vLift = 0.0;
		o.vWorldY = 0.0;
		o.vIsBark = 1.0;
		o.vRockP = vec3f( 0.0 );
		o.vRockN = vec3f( 0.0, 1.0, 0.0 );
		o.vMossy = 0.0;
		return;
	}

	let scale = vec3f( scaleXZ, scaleY, scaleXZ ) * fade;
	var localP = v.position * scale;
	var worldP = root + floraQuatRotate( v.aQuat, localP );
	var worldN = normalize( floraQuatRotate( v.aQuat, v.normal / max( scale, vec3f( 1e-4 ) ) ) );

	// Billboard leaf cards (aFlora.z = cardSize > 0) using uniform camera basis so shadow & main passes match
	let cardSize = v.aFlora.z * scaleXZ * fade;
	if ( cardSize > 0.0005 ) {
		worldP += ( floraParams.camRight * v.aFlora.x + floraParams.camUp * v.aFlora.y ) * cardSize;
	}

	// Travelling trade-wind gust + harmonic sway (or gentle ripple bobbing for floating lily pads)
	let swayWeight = v.aFlora.w;
	if ( swayWeight > 0.0001 ) {
		let worldCoord = root.xz + floraParams.worldOffset;
		${ isLily ? `
		let bob = sin( floraParams.time * 1.45 + dot( worldCoord, vec2f( 0.45, 0.37 ) ) + localP.x * 1.1 ) * 0.014;
		worldP.y += bob;
		worldP.x += cos( floraParams.time * 0.7 + worldCoord.y * 0.3 ) * 0.015;` : `
		let gust = floraVnoise( worldCoord * 0.030 - floraParams.gustOffset * 0.045 );
		let phase = floraParams.time * ( 1.45 + floraParams.windAmt * 0.65 ) + dot( worldCoord, vec2f( 0.18, 0.13 ) ) + localP.x * 0.55;
		let flutter = sin( phase * 2.15 + localP.z * 1.35 ) * 0.24;
		let amp = ( 0.32 + floraParams.windAmt * 1.30 ) * swayWeight * scaleY;
		let wd = floraParams.windDir;
		let perp = vec2f( -wd.y, wd.x );
		let dispXZ = ( wd * ( 0.38 + gust * 1.05 + sin( phase ) * 0.34 ) + perp * ( cos( phase * 0.82 ) * 0.22 + flutter ) ) * amp;
		worldP.x += dispXZ.x;
		worldP.z += dispXZ.y;
		worldP.y -= length( dispXZ ) * 0.20;` }
	}

	let isBark = select( 0.0, 1.0, v.uv.x > 1.5 );
	// Calibrated PBR per-instance modulation (no artificial 2x overbrightening -> deep realistic tropical foliage!)
	let barkVar = mix( vec3f( 0.84, 0.82, 0.78 ), vec3f( 1.14, 1.10, 1.05 ), clamp( dot( v.aColorScale.rgb, vec3f( 0.35, 0.50, 0.15 ) ), 0.0, 1.0 ) );
	let instMul = mix( v.aColorScale.rgb, barkVar, isBark );

	v.useWorld = true;
	v.worldPos = worldP;
	v.worldNormal = worldN;
	o.vTint = v.color.rgb * instMul;
	o.vLift = max( worldP.y - root.y, 0.0 );
	o.vWorldY = worldP.y;
	o.vIsBark = isBark;
	// rock surface inputs: object-space position (stable under the floating origin), world
	// normal, and moss amount carried by the instance tint's green excess
	o.vRockP = v.position * vec3f( scaleXZ, scaleY, scaleXZ ) + vec3f( v.aColorScale.r * 13.7, 0.0, v.aColorScale.b * 7.3 );
	o.vRockN = worldN;
	o.vMossy = smoothstep( 0.015, 0.08, v.aColorScale.g - max( v.aColorScale.r, v.aColorScale.b ) );
`,
		surface: /* wgsl */`
	var alb = in.vs.vTint;
	var rough = 0.78;
	var trans = vec3f( 0.0 );
	var ao = mix( 0.58, 1.0, smoothstep( 0.0, 1.4, in.vs.vLift ) );
	${ hasMap ? `
	let uvGx = dpdx( in.uv );
	let uvGy = dpdy( in.uv );
	if ( in.vs.vIsBark < 0.5 ) {
		let tex = sampleFloraMap( in.uv, uvGx, uvGy );
		s.alpha = tex.a;
		alb = alb * tex.rgb * ${ isMoss ? '1.12' : '1.08' };
		rough = ${ leafRough.toFixed( 2 ) };
		// Rich backlit chlorophyll translucency (warm golden-emerald sun scatter through leaves & fronds)
		trans = alb * vec3f( ${ isMoss ? '1.10, 1.14, 0.88' : '1.22, 1.26, 0.44' } ) * ${ transMul.toFixed( 2 ) };
		ao = mix( ${ isMoss ? '0.78' : '0.68' }, 1.0, smoothstep( 0.1, 2.4, in.vs.vLift ) );
	} else {
		s.alpha = 1.0;
		// Ringed bark / fibrous grain along stem + damp waterline darkening & subtle mossy sheen on wet roots
		let ring = sin( in.uv.y * 148.0 + sin( in.uv.x * 11.0 ) * 1.4 ) * 0.075 + 0.96;
		let waterWet = 1.0 - smoothstep( -0.05, 0.78, in.vs.vWorldY );
		alb = alb * ring * mix( 1.0, 0.52, waterWet );
		rough = mix( 0.86, 0.34, waterWet );
		ao = mix( 0.54, 1.0, smoothstep( 0.0, 1.6, in.vs.vLift ) );
	}` : isLily ? `
	s.alpha = 1.0;
	// Glossy waxy floating water-lily pads with delicate sunlit translucency
	rough = 0.32;
	trans = alb * vec3f( 1.15, 1.25, 0.50 ) * 0.24;
	ao = 0.95;` : `
	s.alpha = 1.0;
	let waterWet = 1.0 - smoothstep( -0.05, 0.52, in.vs.vWorldY );
	alb *= mix( 1.0, 0.56, waterWet );
	rough = mix( ${ glossy ? '0.46' : '0.68' }, 0.32, waterWet );
	if ( in.uv.y > 0.04 && in.uv.x < 2.15 ) {
		trans = alb * vec3f( 1.16, 1.22, 0.46 ) * ( 0.16 + 0.22 * in.uv.y );
		ao = mix( 0.44, 1.0, smoothstep( 0.0, 0.75, in.uv.y ) );
	}
	if ( in.uv.x > 3.0 ) {
		// ---- procedural fractured rock: grain, strata, cracks, lichen, moss, wet / algae band
		let P = in.vs.vRockP;
		let Nw = normalize( in.vs.vRockN );
		let n1 = floraNoise3( P * 1.6 );
		let n2 = floraNoise3( P * 4.7 + vec3f( 3.1, 1.7, 5.3 ) );
		let n3 = floraNoise3( P * 15.0 + vec3f( 7.7, 2.2, 9.1 ) );
		let n4 = floraNoise3( P * 41.0 );
		let strata = sin( P.y * 8.5 + n1 * 5.5 + P.x * 0.6 ) * 0.5 + 0.5;
		var rc = in.vs.vTint * ( 0.74 + 0.42 * n1 ) * ( 0.88 + 0.24 * n2 ) * ( 0.92 + 0.16 * n3 ) * ( 0.95 + 0.1 * n4 ) * mix( 0.9, 1.07, strata );
		let crack = ( 1.0 - smoothstep( 0.0, 0.035, abs( n2 - 0.5 ) ) ) * smoothstep( 0.3, 0.6, n1 );
		let crackF = 1.0 - smoothstep( 0.0, 0.025, abs( n3 - 0.5 ) );
		rc = rc * ( 1.0 - crack * 0.55 ) * ( 1.0 - crackF * 0.22 );
		// grey-white and ochre lichen rosettes
		let lich = smoothstep( 0.68, 0.78, n3 * 0.55 + n2 * 0.45 );
		rc = mix( rc, mix( vec3f( 0.46, 0.45, 0.40 ), vec3f( 0.42, 0.30, 0.10 ), step( 0.5, n1 ) ), lich * 0.4 );
		// moss / ferny cushions on the up-facing facets and in the cracks (mossy instances)
		let up = Nw.y + ( n1 - 0.5 ) * 0.8 + ( n3 - 0.5 ) * 0.2;
		let mossAmt = clamp( smoothstep( 0.3, 0.72, up ) * in.vs.vMossy + crack * 0.4 * in.vs.vMossy, 0.0, 1.0 ) * smoothstep( 0.2, 0.9, in.vs.vWorldY );
		let mossC = mix( vec3f( 0.03, 0.06, 0.012 ), vec3f( 0.09, 0.14, 0.03 ), n3 ) * ( 0.85 + 0.3 * n4 );
		rc = mix( rc, mossC, mossAmt * 0.9 );
		// darker wet rock + green-brown algae fringe at and below the waterline
		let wetR = 1.0 - smoothstep( -0.1, 0.55, in.vs.vWorldY );
		let algae = wetR * smoothstep( 0.35, 0.65, n2 ) * ( 1.0 - smoothstep( -0.9, -0.2, -in.vs.vWorldY - 0.9 ) );
		rc = mix( rc, rc * vec3f( 0.42, 0.44, 0.38 ), wetR );
		rc = mix( rc, vec3f( 0.035, 0.05, 0.02 ), algae * 0.6 );
		alb = rc;
		rough = mix( mix( 0.8, 0.94, n3 ) - mossAmt * 0.05, 0.28, wetR );
		trans = vec3f( 0.0 );
		ao = mix( 0.5, 1.0, smoothstep( 0.0, 0.8, in.vs.vLift ) ) * ( 1.0 - crack * 0.35 );
	}` }
	s.albedo = alb;
	s.roughness = rough;
	s.translucency = trans;
	s.ao = ao;
`,
	} );
	if ( terrainGPU && terrainGPU.sunModulationModule ) {

		mat.defines.MATERIAL_SUN_MODULATION = 1;

	}
	return mat;

}

export class IslandFlora {

	constructor( { scene, data, terrainGPU, quality = 'balanced', spawnPos = null } ) {

		this.scene = scene;
		this.data = data;
		this.terrainGPU = terrainGPU;
		this.tier = TIERS[ quality ] || TIERS.balanced;
		this.spawnVirtual = spawnPos ? { x: spawnPos.x + data.offsetX, z: spawnPos.z + data.offsetZ } : null;

		this._noiseA = new Noise2D( ( data.seed ^ 0x1f35a9c1 ) >>> 0 );
		this._noiseB = new Noise2D( ( data.seed ^ 0x7a92c4e3 ) >>> 0 );
		this._noiseC = new Noise2D( ( data.seed ^ 0x4b81d2f7 ) >>> 0 );

		this.params = new UniformBlock( 'FloraParams', {
			camPos: [ 'vec3f', new Vector3() ],
			camRight: [ 'vec3f', new Vector3( 1, 0, 0 ) ],
			camUp: [ 'vec3f', new Vector3( 0, 1, 0 ) ],
			windDir: [ 'vec2f', new Vector2( 1, 0 ) ],
			gustOffset: [ 'vec2f', new Vector2() ],
			worldOffset: [ 'vec2f', new Vector2() ],
			time: [ 'f32', 0 ],
			windAmt: [ 'f32', 0.4 ],
		}, { label: 'flora' } );
		this._gust = new Vector2();

		this.sharedModule = new ShaderModule( {
			name: 'floraShared',
			deps: [ commonModule ],
			uniforms: this.params,
			uniformName: 'floraParams',
			code: FLORA_WGSL,
		} );

		// Build crisp procedural botanical textures
		const frondTex = createPalmFrondTexture();
		const fernTex = createFernFrondTexture();
		const leafTex = createLeafClusterTexture();
		const cypressTex = createCypressFoliageTexture();
		const bananaTex = createBananaLeafTexture();
		const mossTex = createSpanishMossTexture();

		// Species-tuned PBR materials
		const t = this.tier;
		const palmMat = createFloraMaterial( { name: 'FloraPalm', mapTex: frondTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius, alphaTest: 0.34, leafRough: 0.42, transMul: 0.44 } );
		const treeFernMat = createFloraMaterial( { name: 'FloraTreeFern', mapTex: fernTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius * 0.9, alphaTest: 0.34, leafRough: 0.52, transMul: 0.42 } );
		const broadleafMat = createFloraMaterial( { name: 'FloraBroadleaf', mapTex: leafTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius, alphaTest: 0.38, leafRough: 0.52, transMul: 0.32 } );
		const bananaMat = createFloraMaterial( { name: 'FloraBanana', mapTex: bananaTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius * 0.65, alphaTest: 0.34, leafRough: 0.32, transMul: 0.48 } );
		const mangroveMat = createFloraMaterial( { name: 'FloraMangrove', mapTex: leafTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius * 0.92, alphaTest: 0.38, leafRough: 0.42, transMul: 0.28 } );
		const cypressMat = createFloraMaterial( { name: 'FloraCypress', mapTex: cypressTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius, alphaTest: 0.34, leafRough: 0.58, transMul: 0.34 } );
		const mossMat = createFloraMaterial( { name: 'FloraSpanishMoss', mapTex: mossTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.nearTree * 0.92, alphaTest: 0.26, leafRough: 0.84, transMul: 0.46, isMoss: true } );
		const shrubMat = createFloraMaterial( { name: 'FloraShrub', mapTex: leafTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.microRadius, alphaTest: 0.38, leafRough: 0.48, transMul: 0.34 } );
		const fernMat = createFloraMaterial( { name: 'FloraFern', mapTex: fernTex, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.microRadius * 0.92, alphaTest: 0.34, leafRough: 0.50, transMul: 0.42 } );
		const solidUnderMat = createFloraMaterial( { name: 'FloraSolidUnder', mapTex: null, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.microRadius, glossy: false } );
		const lilyMat = createFloraMaterial( { name: 'FloraLilyPad', mapTex: null, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.microRadius * 0.95, isLily: true } );
		const snagMat = createFloraMaterial( { name: 'FloraSnagWood', mapTex: null, sharedModule: this.sharedModule, terrainGPU, fadeDist: t.macroRadius * 0.85, glossy: false } );

		this.layers = {};
		const addLayer = ( key, builder, cap, mat, castShadow ) => {

			const inst = createInstancedFlora( builder, cap );
			const mesh = new Mesh( inst.geometry, mat );
			mesh.name = 'flora ' + key;
			mesh.frustumCulled = false;
			mesh.castShadow = castShadow;
			mesh.receiveShadow = true;
			mesh.staticVelocity = true;
			mesh.visible = false;
			mesh.layers.set( LAYERS.OPAQUE );
			scene.add( mesh );
			this.layers[ key ] = { ...inst, mesh, n: 0 };

		};

		const c = t.cap;

		// ---- MACRO CANOPY SPECIES
		const palmSeeds = [ 211, 264, 317, 358 ];
		this.palmLeans = palmSeeds.map( palmLeanOf );
		palmSeeds.forEach( ( seed, i ) => {

			addLayer( 'palmNear' + i, buildPalm( seed, false ), Math.ceil( c.palmNear / 4 ), palmMat, true );
			addLayer( 'palmFar' + i, buildPalm( seed, true ), Math.ceil( c.palmFar / 4 ), palmMat, false );

		} );

		[ 1402, 1419, 1438 ].forEach( ( seed, i ) => {

			addLayer( 'tfNear' + i, buildTreeFern( seed, false ), Math.ceil( c.treefernNear / 3 ), treeFernMat, true );
			addLayer( 'tfFar' + i, buildTreeFern( seed, true ), Math.ceil( c.treefernFar / 3 ), treeFernMat, false );

		} );

		[ 101, 138, 175 ].forEach( ( seed, i ) => {

			addLayer( 'blNear' + i, buildBroadleaf( seed, false ), Math.ceil( c.broadleafNear / 3 ), broadleafMat, true );
			addLayer( 'blFar' + i, buildBroadleaf( seed, true ), Math.ceil( c.broadleafFar / 3 ), broadleafMat, false );

		} );

		[ 411, 439, 467 ].forEach( ( seed, i ) => {

			addLayer( 'banNear' + i, buildTropicalBanana( seed, false ), Math.ceil( c.bananaNear / 3 ), bananaMat, true );
			addLayer( 'banFar' + i, buildTropicalBanana( seed, true ), Math.ceil( c.bananaFar / 3 ), bananaMat, false );

		} );

		[ 1201, 1237, 1263 ].forEach( ( seed, i ) => {

			addLayer( 'mgNear' + i, buildMangrove( seed, false ), Math.ceil( c.mangroveNear / 3 ), mangroveMat, true );
			addLayer( 'mgFar' + i, buildMangrove( seed, true ), Math.ceil( c.mangroveFar / 3 ), mangroveMat, false );

		} );

		[ 1601, 1637, 1679 ].forEach( ( seed, i ) => {

			addLayer( 'cypNear' + i, buildBaldCypress( seed, false ), Math.ceil( c.cypressNear / 3 ), cypressMat, true );
			addLayer( 'cypFar' + i, buildBaldCypress( seed, true ), Math.ceil( c.cypressFar / 3 ), cypressMat, false );

		} );

		[ 1711, 1747 ].forEach( ( seed, i ) => {

			addLayer( 'mossNear' + i, buildSpanishMoss( seed, false ), Math.ceil( c.mossNear / 2 ), mossMat, false );

		} );

		[ 1301, 1318 ].forEach( ( seed, i ) => {

			addLayer( 'snagNear' + i, buildDeadSnag( seed, false ), Math.ceil( c.snagNear / 2 ), snagMat, true );
			addLayer( 'snagFar' + i, buildDeadSnag( seed, true ), Math.ceil( c.snagFar / 2 ), snagMat, false );

		} );

		// ---- MICRO UNDERSTORY & WETLAND PROPS
		[ 601, 614, 627 ].forEach( ( seed, i ) => {

			addLayer( 'shrubNear' + i, buildShrub( seed, false ), Math.ceil( c.shrubNear / 3 ), shrubMat, true );
			addLayer( 'shrubFar' + i, buildShrub( seed, true ), Math.ceil( c.shrubFar / 3 ), shrubMat, false );

		} );

		[ 701, 712, 733 ].forEach( ( seed, i ) => {

			addLayer( 'fernNear' + i, buildFern( seed, false ), Math.ceil( c.fernNear / 3 ), fernMat, false );
			addLayer( 'fernFar' + i, buildFern( seed, true ), Math.ceil( c.fernFar / 3 ), fernMat, false );

		} );

		[ 861, 879 ].forEach( ( seed, i ) => {

			addLayer( 'sedgeNear' + i, buildSedge( seed, false ), Math.ceil( c.sedgeNear / 2 ), solidUnderMat, false );
			addLayer( 'sedgeFar' + i, buildSedge( seed, true ), Math.ceil( c.sedgeFar / 2 ), solidUnderMat, false );

		} );

		[ 801, 822 ].forEach( ( seed, i ) => {

			addLayer( 'reedNear' + i, buildReedStand( seed, false ), Math.ceil( c.reedNear / 2 ), solidUnderMat, false );
			addLayer( 'reedFar' + i, buildReedStand( seed, true ), Math.ceil( c.reedFar / 2 ), solidUnderMat, false );

		} );

		[ 901, 933 ].forEach( ( seed, i ) => {

			addLayer( 'lilyNear' + i, buildLilyPadCluster( seed, false ), Math.ceil( c.lilyNear / 2 ), lilyMat, false );
			addLayer( 'lilyFar' + i, buildLilyPadCluster( seed, true ), Math.ceil( c.lilyFar / 2 ), lilyMat, false );

		} );

		addLayer( 'calamites0', buildCalamites( 1501, false ), Math.ceil( c.calamites / 2 ), solidUnderMat, false );
		addLayer( 'calamites1', buildCalamites( 1523, true ), Math.ceil( c.calamites / 2 ), solidUnderMat, false );

		addLayer( 'knees0', buildCypressKnees( 1801, false ), Math.ceil( c.knees / 2 ), solidUnderMat, false );
		addLayer( 'knees1', buildCypressKnees( 1829, true ), Math.ceil( c.knees / 2 ), solidUnderMat, false );

		addLayer( 'log0', buildFallenLog( 1103, false ), Math.ceil( c.log / 2 ), snagMat, true );
		addLayer( 'log1', buildFallenLog( 1117, true ), Math.ceil( c.log / 2 ), snagMat, false );

		[ 2001, 2027, 2053 ].forEach( ( seed, i ) => {

			addLayer( 'boulder' + i, buildBoulder( seed, false ), Math.ceil( c.boulder / 3 ), snagMat, true );

		} );

		addLayer( 'coconut0', buildCoconut( 5501 ), c.coconut, solidUnderMat, false );

		this.macroCells = new Map();
		this.microCells = new Map();
		this.macroQueue = [];
		this.microQueue = [];
		this._macroCX = NaN;
		this._macroCZ = NaN;
		this._microCX = NaN;
		this._microCZ = NaN;
		this._ox = NaN;
		this._oz = NaN;
		this._macroDirty = true;
		this._microDirty = true;
		this._tick = 0;

		this._euler = new Euler();
		this._quat = new Quaternion();
		this._color = new Color();

	}

	// Sample island ecology at virtual coordinates (vx, vz) — NOW INCLUDES SHALLOW SWAMP & INLAND WATER!
	_sampleSite( vx, vz, allowWater = false ) {

		const data = this.data;
		const desc = data.descriptorAt( vx, vz );
		if ( ! desc ) return null;
		const grid = data.gridFor( desc );
		if ( ! grid ) return null;
		const lx = vx - desc.cx, lz = vz - desc.cz;
		const edge = desc.half - Math.max( Math.abs( lx ), Math.abs( lz ) );
		if ( edge < 25 ) return null;

		const h = data.worldHeightAt( vx, vz );
		if ( ! allowWater && h < 0.14 ) return null;
		if ( allowWater && h < - 2.6 ) return null;

		const wet = sampleIslandCode( grid, grid.wet, lx, lz );
		const body = sampleIslandCode( grid, grid.body, lx, lz );
		const nav = grid.navMask ? sampleIslandCode( grid, grid.navMask, lx, lz ) : 0;
		const fresh = sampleIslandField( grid, grid.fresh, lx, lz );
		const swamp = sampleIslandField( grid, grid.swamp, lx, lz );
		const sDist = sampleIslandField( grid, seaDistance( grid ), lx, lz );

		// Reject open deep sea (body === 1 below waterline), unless rocky coastal headland boulder zone
		const inInlandWater = ( body >= 2 || ( wet && body !== 1 ) ) && h < 0.08;
		if ( ! inInlandWater && h < - 0.35 ) return null;
		if ( ! allowWater && ( ( body >= 2 && h < 0.15 ) || ( wet && h < 0.14 ) ) ) return null;

		const hX1 = data.worldHeightAt( vx + 2.5, vz ), hX0 = data.worldHeightAt( vx - 2.5, vz );
		const hZ1 = data.worldHeightAt( vx, vz + 2.5 ), hZ0 = data.worldHeightAt( vx, vz - 2.5 );
		const gx = ( hX1 - hX0 ) / 5, gz = ( hZ1 - hZ0 ) / 5;
		const slope = Math.hypot( gx, gz );
		if ( ! inInlandWater && slope > 1.08 ) return null;

		const fx = grid.flowX ? sampleIslandField( grid, grid.flowX, lx, lz ) : 0;
		const fz = grid.flowZ ? sampleIslandField( grid, grid.flowZ, lx, lz ) : 0;
		const flow = Math.hypot( fx, fz );
		const dirX = grid.dirX ? sampleIslandField( grid, grid.dirX, lx, lz ) : gx;
		const dirZ = grid.dirZ ? sampleIslandField( grid, grid.dirZ, lx, lz ) : gz;

		return { grid, lx, lz, h, gx, gz, slope, wet, body, nav, flow, fresh, swamp, seaDist: sDist, inInlandWater, dirX, dirZ };

	}

	_pushRec( list, rx, y, rz, scaleY, scaleXZ, q, r, g, b ) {

		list.push( rx, y, rz, scaleY, q.x, q.y, q.z, q.w, r, g, b, scaleXZ );

	}

	// Subtle per-instance linear tint around neutral white (keeps authored SRGB botanical colors true!)
	_tint( hShift, sAmt, lVal ) {

		this._color.setHSL( hShift, sAmt, lVal, SRGBColorSpace );
		return this._color;

	}

	_generateMacroCell( cx, cz ) {

		const rand = mulberry32( hashCell( cx, cz, 0x91a7 ) );
		const vx0 = cx * MACRO_CELL, vz0 = cz * MACRO_CELL;
		const qDensity = this.tier.density;

		// Quick 9-point land-or-shallow-wetland check (allows swamp basins below y=0!)
		let hasSite = false;
		for ( let j = 0; j <= 2 && ! hasSite; j ++ ) {

			for ( let i = 0; i <= 2; i ++ ) {

				if ( this.data.worldHeightAt( vx0 + ( 0.15 + i * 0.35 ) * MACRO_CELL, vz0 + ( 0.15 + j * 0.35 ) * MACRO_CELL ) > - 1.4 ) {

					hasSite = true;
					break;

				}

			}

		}
		if ( ! hasSite ) return { empty: true };

		const out = {
			palm0: [], palm1: [], palm2: [], palm3: [],
			tf0: [], tf1: [], tf2: [],
			bl0: [], bl1: [], bl2: [],
			ban0: [], ban1: [], ban2: [],
			mg0: [], mg1: [], mg2: [],
			cyp0: [], cyp1: [], cyp2: [],
			moss0: [], moss1: [],
			snag0: [], snag1: [],
		};
		let any = false;
		const STEP = 6.2; // tighter lattice for genuinely dense beach forests & lush dread swamps!

		for ( let gz = 0; gz < MACRO_CELL - 1e-4; gz += STEP ) {

			for ( let gx = 0; gx < MACRO_CELL - 1e-4; gx += STEP ) {

				const rx = gx + rand() * STEP;
				const rz = gz + rand() * STEP;
				const vx = vx0 + rx, vz = vz0 + rz;

				if ( this.spawnVirtual && Math.hypot( vx - this.spawnVirtual.x, vz - this.spawnVirtual.z ) < 5.5 ) continue;

				const s = this._sampleSite( vx, vz, true );
				if ( ! s ) continue;

				const grove = 0.5 + 0.88 * this._noiseA.fbm( vx * 0.0055, vz * 0.0055, 3 );
				const clearing = 0.5 + 0.88 * this._noiseB.fbm( vx * 0.013 + 7.1, vz * 0.013 - 4.3, 2 );
				const clump = 0.5 + 0.88 * this._noiseC.fbm( vx * 0.022 - 4.2, vz * 0.022 + 8.7, 2 );

				// ================================================================
				// HABITAT 1: DREAD SWAMP / BAYOU WETLANDS (Image 1 "STILLWATER"!)
				// ================================================================
				if ( s.swamp > 0.18 && s.h < 4.5 && s.h > - 1.15 ) {

					// Keep navigable sloughs & central boat channels strictly open!
					if ( s.nav === 1 || ( s.inInlandWater && s.h < - 0.95 ) ) continue;

					// Also check a small 4m radius around navigable water so tall trees frame channels gracefully without blocking boats
					const swampStr = sstep( 0.18, 0.52, s.swamp );
					const inShallows = s.h < 0.18;
					const onHummock = s.h >= 0.12 && s.h < 2.2;

					// Bald Cypress: towering majestic buttressed swamp giant with draped Spanish moss!
					const pCypress = ( inShallows ? 0.24 : onHummock ? 0.30 : 0.18 ) * swampStr * ( 0.65 + 0.65 * clump ) * qDensity;
					// Red Mangrove: dense interlocking stilt-root canopy standing straight in blackwater shallows & hummock rims!
					const pMangrove = ( inShallows ? 0.36 : onHummock ? 0.28 : 0.12 ) * swampStr * ( 0.60 + 0.70 * grove ) * qDensity;
					// Dread Swamp Dead Snags: haunting skeletal trees standing in eerie pockets
					const pSnag = ( inShallows ? 0.065 : 0.045 ) * swampStr * sstep( 0.38, 0.78, 1 - clump ) * qDensity;
					// Giant Tree Ferns on mossy swamp hummocks & humid wetland borders
					const pSwampTF = ( onHummock ? 0.14 : s.h >= 0.4 ? 0.18 : 0 ) * swampStr * qDensity;

					const roll = rand();
					if ( roll < pCypress ) {

						const variant = ( rand() * 3 ) | 0;
						const scale = 0.78 + rand() * 0.58;
						const scaleY = scale * ( 0.92 + rand() * 0.26 );
