// Material presets and their limits, in mm.
// EXAMPLE VALUES ONLY. Confirm minimum wall and heights with the caster before testing.

export const MATERIALS = {
  'resin-silver': {
    id: 'resin-silver',
    name: 'Castable resin → silver',
    minWall: 0.8,
    minHeight: 0.8,
    maxHeight: 4.0,
  },
  'resin-gold': {
    id: 'resin-gold',
    name: 'Castable resin → 18k gold',
    minWall: 0.6,
    minHeight: 0.6,
    maxHeight: 3.5,
  },
  'pla-test': {
    id: 'pla-test',
    name: 'PLA test print (FDM)',
    minWall: 1.2,
    minHeight: 1.0,
    maxHeight: 12.0,
  },
};

export const DEFAULT_MATERIAL = 'resin-silver';
