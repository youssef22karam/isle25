// Fresh water's growth, without the water: the kelp, weed and lilies of the lakes, rivers and wetlands, and
// the beds they stand on - all of it part of the island itself, drawn by the island's own renderer in the
// island's own frame. There is no other screen and nothing is loaded.
//
//   Growth.js          what grows where, as long as the bed lies under the old water line
//   WeedMotion.js      how it moves: one swell for the whole water, the current, eddies
//   BedProps.js        the furniture of the bed, sculpted: rocks, slabs, stones, pebbles, mussels, wood, tufts
//   BedScatter.js      where it lies;   PropMaterial.js  what it looks like
//   BedShading.js      the ground of each kind of bed (given to the terrain: see createFreshBed)
//
// DRY-WORLD ADAPTATION (this build has no water in it): the stock file also carried the look of the water
// around the eye - UnderwaterView.js (the underwater present pass), Motes.js (specks and bubbles adrift in
// the column) and Shoal.js (shoals of fish). Those were the water itself, not what grew in it, so they are
// NOT restored: this class wires Growth alone, exactly as stock wired it, and the frame's present pass is
// islands-main's own plain tonemap. The plants are placed by the bed under sea level (the depth datum the
// island already has) and stand now on the dry beds; their sway still answers WeedMotion's swell and
// current, which are the plants' own motion, not a water surface.
import { sampleIslandField } from '../islands/IslandGen.js';
import { Growth, ENV_OF } from './Growth.js';
export { createFreshBed } from './BedShading.js';
export class Freshwater {
	constructor( { scene, data, quality = 'balanced' } ) {
		this.data = data;
		// the way a river runs, from the island generator's own flow field
		const riverFlow = ( vx, vz ) => {
			const desc = data.descriptorAt ? data.descriptorAt( vx, vz ) : null;
			const grid = desc && data.gridFor ? data.gridFor( desc ) : null;
			if ( ! grid || ! grid.flowX || ! grid.flowZ ) return null;
			const fx = sampleIslandField( grid, grid.flowX, vx - desc.cx, vz - desc.cz ), fz = sampleIslandField( grid, grid.flowZ, vx - desc.cx, vz - desc.cz );
			return Number.isFinite( fx ) && Number.isFinite( fz ) ? [ fx, fz ] : null;
		};
		this.growth = new Growth( { scene, data, quality, riverFlow } );
	}
	// moving: the world's window is being moved under the player (the floating origin: its offset has
	// changed but its ground is not yet filled in), so nothing may be grown from it this frame.
	update( dt, camera, moving = false ) {
		this.growth.animate( dt );
		if ( ! moving ) this.growth.update( camera );
	}
}
export { ENV_OF };
