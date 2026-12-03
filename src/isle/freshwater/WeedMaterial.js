// How the fresh-water plants and the furniture of the bed are drawn: three materials for the island's own renderer.
//
//   WeedMotion.js     the water's motion (one swell for the whole water, the current, eddies) and how a stem, a
//                     blade and a leaf answer it: the vertex stage of every plant
//   PropMaterial.js   stone, wood and shell, and the tufts that sway among them
//   here              what a blade, a float, a stipe and a lily pad look like
//
// All of them are lit by the scene's own lighting, so they take the caustics, the water column's colour and the
// sun's shadows exactly as the bed beside them does (ocean/UnderwaterLighting.js, freshwater/FreshLight.js).
import { ShaderModule, Material, commonModule } from '../engine/webgpu.js';
import { WEED_WGSL, PLANT_VERTEX, createWeedParams } from './WeedMotion.js';
import { createPropMaterials } from './PropMaterial.js';
const PLANT_SURFACE = /* wgsl */`
	let part = in.vs.vPart;
	let kind = in.vs.vKind;
	let tint = in.vs.vTone;
	let u = in.uv.x;
	let w = in.uv.y;
	var albedo = tint;
	var rough = 0.5;
	var through = vec3f( 0.0 );
	var nrm = in.N;
	if ( part > 2.5 ) {
		// a lily pad: glossy and veined above, dull red-brown beneath
		let above = in.V.y > 0.0;
		let vein = smoothstep( 0.92, 1.0, abs( sin( w * 44.0 ) ) ) * u * 0.5;
		let topCol = mix( tint, tint * vec3f( 1.5, 1.35, 0.9 ), vein ) * ( 0.8 + 0.3 * u );
		let underCol = vec3f( 0.16, 0.07, 0.05 ) * ( 0.7 + 0.5 * u );
		albedo = select( underCol, topCol, above );
		rough = select( 0.7, 0.4, above );
		through = tint * vec3f( 0.9, 1.1, 0.35 ) * 0.16;
	} else if ( part > 1.5 ) {
		// the floats: small glossy bladders
		albedo = tint * vec3f( 1.15, 1.05, 0.7 );
		rough = 0.3;
		through = albedo * 0.14;
	} else if ( part > 0.5 ) {
		// a blade: darker toward the stalk and down the middle, finely streaked, paler at its ruffled edges
		let streak = sin( w * 37.0 + sin( u * 11.0 ) * 2.0 ) * 0.06 + 0.97;
		let blotch = sin( u * 23.0 + w * 3.0 ) * sin( u * 7.3 ) * 0.08 + 1.0;
		let middle = 1.0 - pow( max( 1.0 - abs( w ), 0.0 ), 6.0 ) * 0.18;
		let edge = smoothstep( 0.7, 1.0, abs( w ) ) * 0.25 + 1.0;
		let toTip = mix( 0.6, 1.12, smoothstep( 0.0, 0.5, u ) );
		albedo = tint * ( streak * blotch * middle * edge * toTip );
		// reeds bleach toward their tips, out in the air
		albedo = mix( albedo, vec3f( 0.42, 0.34, 0.15 ), select( 0.0, smoothstep( 0.5, 1.0, u ) * 0.4, kind > 2.5 ) );
		// close up, the ruffles and veins tip the light
		let close = smoothstep( 8.0, 1.2, distance( in.P, frame.cameraPos ) );
		let relief = ( sin( u * 26.0 + w * 2.0 ) * w * w * 0.004 + sin( w * 15.0 ) * 0.0005 ) * close;
		nrm = perturbNormalByHeight( in.P, in.N, dpdx( relief ), dpdy( relief ), 1.0 );
		rough = 0.45;
		// light through the blade comes out warmer: the gold of kelp seen against the sun
		through = albedo * vec3f( 1.25, 1.05, 0.55 ) * 0.17;
	} else {
		// stipes and stems
		albedo = tint * vec3f( 0.36, 0.38, 0.48 ) * ( 0.85 + 0.2 * sin( u * 310.0 ) );
		rough = 0.6;
		through = albedo * 0.08;
	}
	s.albedo = albedo;
	s.roughness = rough;
	s.normal = nrm;
	s.translucency = through;
	s.ao = in.vs.vShade;
`;
export function createWeedMaterials() {
	const params = createWeedParams();
	const module = new ShaderModule( { name: 'weed', deps: [ commonModule ], uniforms: params, uniformName: 'weed', code: WEED_WGSL } );
	const instance = { aRoot: 'vec4f', aShape: 'vec4f', aFlow: 'vec4f', aTint: 'vec4f' };
	const plants = new Material( {
		name: 'FreshwaterPlants',
		side: 'double',
		color: [ 0.16, 0.2, 0.06 ], // what a plant deep under the water looks like from above it (MeshShader's submergedHidden)
		roughness: 0.5,
		modules: [ module ],
		attributes: { aAttach: 'vec4f', aBlade: 'vec4f', ...instance },
		varyings: { vPart: 'f32', vKind: 'f32', vTone: 'vec3f', vShade: 'f32' },
		vertex: PLANT_VERTEX,
		surface: PLANT_SURFACE,
	} );
	return { params, plants, ...createPropMaterials( module, instance ) };
}
