import { Mesh, Vector2, Vector3 } from '../engine/index.js';
import { ShaderModule } from '../engine/gpu/Shader.js';
import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';
import { CDLOD } from '../core/CDLOD.js';
import { standard } from '../materials/Materials.js';
import { Noise2D } from '../util/Noise.js';
import { seaDistance } from '../islands/IslandGen.js';

const clamp = ( value, lo = 0, hi = 1 ) => Math.max( lo, Math.min( hi, value ) );
const smooth = ( a, b, v ) => { const t = clamp( ( v - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); };
const blend = ( a, b, t ) => [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * t ];

// Bake only the broad biome colours. The near terrain keeps its higher-resolution
// splats and detail; this texture makes the entire 7.2 km island affordable.
export function islandColours( grid ) {

	const { N, cell, heights, body, swamp, fresh, desc } = grid;
	const coast = seaDistance( grid );
	const noise = new Noise2D( ( desc.seed ^ 0x51a7 ) >>> 0 );
	const result = new Uint8Array( N * N * 4 );
	const H = ( x, z ) => heights[ clamp( z, 0, N - 1 ) * N + clamp( x, 0, N - 1 ) ];
	for ( let z = 0; z < N; z ++ ) for ( let x = 0; x < N; x ++ ) {

		const k = z * N + x;
		const h = heights[ k ];
		const sx = ( H( x + 1, z ) - H( x - 1, z ) ) / ( 2 * cell );
		const sz = ( H( x, z + 1 ) - H( x, z - 1 ) ) / ( 2 * cell );
		const slope = 1 - 1 / Math.hypot( 1, sx, sz );
		const vx = desc.cx + ( x + 0.5 ) * cell - desc.half;
		const vz = desc.cz + ( z + 0.5 ) * cell - desc.half;
		const n = noise.fbm( vx / 175, vz / 175, 3 );
		const m = clamp( 0.5 + n * 0.6 );
		let c;

		if ( h < -0.1 ) {

			const depth = -h;
			c = blend( [ 218, 215, 184 ], [ 133, 149, 139 ], smooth( 2, 35, depth ) );
			if ( body[ k ] === 2 ) c = blend( [ 162, 166, 126 ], [ 66, 86, 68 ], smooth( 2, 20, depth ) );
			else if ( body[ k ] === 3 || body[ k ] === 4 || body[ k ] === 6 ) c = [ 92, 98, 74 ];
			else if ( body[ k ] === 5 ) c = [ 40, 52, 34 ];
			c = blend( c, [ 46, 82, 56 ], smooth( 2, 10, depth ) * smooth( 0.43, 0.72, m ) * 0.38 );

		} else {

			const sw = swamp[ k ] || 0;
			const fr = fresh[ k ] || 0;
			const meadow = blend( [ 38, 70, 20 ], [ 88, 106, 38 ], m );
			const forest = blend( [ 22, 48, 18 ], [ 54, 78, 28 ], m );
			const rockBase = blend( [ 70, 70, 66 ], [ 140, 136, 126 ], m );
			const rock = blend( rockBase, [ 42, 72, 24 ], smooth( 0.35, 0.72, m ) * smooth( 6, 30, h ) * 0.42 );
			const sand = blend( [ 222, 204, 168 ], [ 248, 236, 204 ], m );
			const forestK = clamp( smooth( 8, 55, h + n * 22 ) + slope * 1.15 );
			const beach = ( 1 - smooth( 42, 118, coast[ k ] ) ) * ( 1 - smooth( 2, 7.5, h ) ) * ( 1 - smooth( 0.24, 0.48, slope ) ) * ( 1 - clamp( sw * 2.5 + fr * 1.4, 0, 1 ) );
			const bare = clamp( smooth( 0.3, 0.6, slope ) * ( 0.55 + 0.45 * smooth( 0.3, 0.7, m ) ) + smooth( 120, 320, h ) * 0.22 ) * ( 1 - sw * 0.8 ); // green tropical hills, rock only on crags
			c = blend( blend( meadow, forest, forestK ), sand, beach );
			c = blend( c, rock, bare );
			const bank = Math.max( sw, fr * 0.45 ) * ( 1 - smooth( 0.8, 4.2, h ) );
			c = blend( c, [ 32, 46, 24 ], bank * 0.72 );

		}
		const o = k * 4;
		const tint = 0.94 + 0.11 * m;
		result[ o ] = clamp( Math.round( c[ 0 ] * tint ), 0, 255 );
		result[ o + 1 ] = clamp( Math.round( c[ 1 ] * tint ), 0, 255 );
		result[ o + 2 ] = clamp( Math.round( c[ 2 ] * tint ), 0, 255 );
		result[ o + 3 ] = 255;

	}
	return result;

}

// The island generator's grid uses texel centres, exactly like the detailed
// window. Bilinear height sampling keeps the two meshes on the same surface.
const HEIGHT_WGSL = /* wgsl */`
fn horizonHeightAt( xz: vec2f ) -> f32 {
	let f = ( xz - mat.horizonOrigin ) / mat.horizonSize * mat.horizonRes - 0.5;
	let p = clamp( f, vec2f( 0.0 ), vec2f( mat.horizonRes - 1.001 ) );
	let ij = vec2i( floor( p ) );
	let t = fract( p );
	let a = textureLoad( horizonHeightTex, ij, 0 ).x;
	let b = textureLoad( horizonHeightTex, ij + vec2i( 1, 0 ), 0 ).x;
	let c = textureLoad( horizonHeightTex, ij + vec2i( 0, 1 ), 0 ).x;
	let d = textureLoad( horizonHeightTex, ij + vec2i( 1, 1 ), 0 ).x;
	let h = mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
	let outside = any( xz < mat.horizonOrigin ) || any( xz > mat.horizonOrigin + vec2f( mat.horizonSize ) );
	return select( h, -40.0, outside );
}
`;

export class HorizonTerrain {

	constructor( { scene, data, grid, gridSize = 28 } ) {

		this.data = data;
		this.grid = grid;
		this.desc = grid.desc;
		this.heightTexture = new Texture( {
			label: 'island horizon height ' + grid.desc.key, width: grid.N, height: grid.N,
			format: 'r32float', data: grid.heights,
		} );
		this.heightTexture.getGPU();
		this.colourTexture = new Texture( {
			label: 'island horizon colour ' + grid.desc.key, width: grid.N, height: grid.N,
			format: 'rgba8unorm-srgb', mips: true, data: islandColours( grid ),
		} );
		this.colourTexture.getGPU();
		generateMipmaps( this.colourTexture );

		const half = data.size * 0.5;
		const protectedEdge = half - 20;
		this.lod = new CDLOD( {
			gridSize, leafSize: 32, levels: 9, rangeFactor: 5.8, maxInstances: 1700,
			minY: -45, maxY: Math.max( grid.maxHeight || 0, 360 ) + 30,
			center: { x: 0, z: 0, size: grid.span }, prefix: 'horizonLod',
			skipNode: ( x, z, s ) => x >= -protectedEdge && z >= -protectedEdge && x + s <= protectedEdge && z + s <= protectedEdge,
		} );
		const material = this.material = standard( {
			name: 'Island horizon', side: 'double', roughness: 0.9,
			underwaterLighting: 'lite', receiveShadows: false,
			uniforms: {
				horizonOrigin: [ 'vec2f', new Vector2() ],
				horizonSize: [ 'f32', grid.span ],
				horizonRes: [ 'f32', grid.N ],
				viewPos: [ 'vec3f', new Vector3() ],
				windowHalf: [ 'f32', half ],
			},
			bindings: {
				horizonHeightTex: { texture: this.heightTexture, sampleType: 'unfilterable-float' },
				horizonColourTex: { texture: this.colourTexture },
			},
			modules: [ this.lod.module, new ShaderModule( { name: 'horizonHeight', code: HEIGHT_WGSL } ) ],
			attributes: { nodeData: 'vec4f' },
		} );
		material.vertex = /* wgsl */`
	let cv = horizonLodMorph( v.nodeData, v.position.xz, mat.viewPos, 0.0 );
	let xz = cv.worldXZ;
	let e = max( 8.0, cv.spacing );
	v.useWorld = true;
	v.worldPos = vec3f( xz.x, horizonHeightAt( xz ), xz.y );
	v.worldNormal = normalize( vec3f(
		horizonHeightAt( xz - vec2f( e, 0.0 ) ) - horizonHeightAt( xz + vec2f( e, 0.0 ) ),
		2.0 * e,
		horizonHeightAt( xz - vec2f( 0.0, e ) ) - horizonHeightAt( xz + vec2f( 0.0, e ) )
	) );
`;
		material.surface = /* wgsl */`
	let uv = clamp( ( in.P.xz - mat.horizonOrigin ) / mat.horizonSize, vec2f( 0.0 ), vec2f( 1.0 ) );
	let biome = textureSample( horizonColourTex, smpAnisoClamp, uv ).rgb;
	// The detailed window owns the centre; the 14 m overlap hides LOD seams.
	if ( all( abs( in.P.xz ) < vec2f( mat.windowHalf - 14.0 ) ) ) { discard; }
	s.albedo = biome;
	s.normal = normalize( in.N );
	s.roughness = select( 0.94, 0.84, in.P.y > 0.0 );
	s.ao = 0.92;
`;
		material.output = /* wgsl */`
	// Aerial perspective gives ridges depth without flattening the near shore.
	let d = length( in.P - frame.cameraPos );
	let haze = smoothstep( 1900.0, 12500.0, d ) * ( 1.0 - frame.cameraUnderwater ) * 0.73;
	r.color = vec4f( mix( r.color.rgb, frame.horizonColor * 0.75, haze ), r.color.a );
`;
		this.mesh = new Mesh( this.lod.geometry, material );
		this.mesh.name = 'Full island horizon ' + grid.desc.key;
		this.mesh.frustumCulled = false;
		this.mesh.castShadow = false;
		this.mesh.receiveShadow = false;
		this.mesh.staticVelocity = true;
		scene.add( this.mesh );
		this.rebase();

	}

	rebase() {

		const { desc, data } = this;
		const x = desc.cx - desc.half - data.offsetX;
		const z = desc.cz - desc.half - data.offsetZ;
		this.lod.fixedRoot.x = x;
		this.lod.fixedRoot.z = z;
		this.material.uniforms.horizonOrigin.value.set( x, z );

	}

	update( camera ) {

		const x = this.desc.cx - this.data.offsetX - camera.position.x;
		const z = this.desc.cz - this.data.offsetZ - camera.position.z;
		this.mesh.visible = Math.hypot( x, z ) < this.desc.half + 10500;
		if ( ! this.mesh.visible ) return;
		camera.getWorldPosition( this.material.uniforms.viewPos.value );
		this.lod.update( camera );

	}

}