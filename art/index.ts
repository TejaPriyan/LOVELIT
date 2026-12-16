// Gathers every generated illustration. The build script (scripts/build-assets.ts) turns these into
// the JSON catalogue and preview pictures; the contact-sheet tool (scripts/sheet.ts) draws them so
// they can be looked at together.

import type { Draft } from './kit.ts';
import { freeFlowers } from './flowers.ts';
import { premiumFlowers } from './flowers-premium.ts';
import { freeButterflies, premiumButterflies } from './butterflies.ts';
import { freeEnvelopes, premiumEnvelopes } from './envelopes.ts';
import { borders, leaves } from './leaves.ts';
import { bows, ribbons } from './ribbons.ts';
import { stamps } from './stamps.ts';
import { frames } from './frames.ts';
import { freePaper, premiumPaper } from './paper.ts';
import { characters } from './characters.ts';
import { celebration } from './celebration.ts';
import { light } from './light.ts';
import { illustrations } from './illustrations.ts';

export function allDrafts(): Draft[] {
  return [...freeFlowers(), ...premiumFlowers(), ...leaves(), ...borders(), ...freeButterflies(), ...premiumButterflies(), ...ribbons(), ...bows(), ...freeEnvelopes(), ...premiumEnvelopes(), ...stamps(), ...frames(), ...freePaper(), ...premiumPaper(), ...characters(), ...celebration(), ...light(), ...illustrations()];
}
