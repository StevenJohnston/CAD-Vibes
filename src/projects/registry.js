/**
 * Central 3D Project Registry for the Parametric CAD Studio.
 *
 * To add a new 3D project:
 *   1. Create a folder under `src/projects/<your-project-id>/` exporting a project definition object.
 *   2. Import it below and add it to the `PROJECTS` array.
 *   3. Set `defaultHidden: true` on any project you want hidden until revealed via the sidebar footer icon.
 */

import { capsuleFillerProject } from './capsule-filler/index.js';
import { grinderSplashShieldProject } from './grinder-splash-shield/index.js';
import { stainedGlassStandProject } from './stained-glass-stand/index.js';
import { inlayTrayProject } from './inlay-tray/index.js';
import { windowDuctProject } from './window-duct/index.js';
import { angleIzerProject } from './angle-izer/index.js';
import { foilApplicatorProject } from './foil-applicator/index.js';
import { ringSawProject } from './ring-saw/index.js';
import { beltGroovingJigProject } from './belt-grooving-jig/index.js';
import { vacuumValveProject } from './vacuum-valve/index.js';
import { lightFixtureProject } from './light-fixture/index.js';

let localProjects = [];
try {
  const mod = await import('./local-registry.js');
  if (Array.isArray(mod?.LOCAL_PROJECTS)) {
    localProjects = mod.LOCAL_PROJECTS;
  }
} catch {
  // Optional git-ignored local projects are not present in pushed/deployed builds
}

export const PROJECTS = [
  ...localProjects,
  capsuleFillerProject,
  lightFixtureProject,
  grinderSplashShieldProject,
  stainedGlassStandProject,
  inlayTrayProject,
  windowDuctProject,
  angleIzerProject,
  foilApplicatorProject,
  beltGroovingJigProject,
  ringSawProject,
  vacuumValveProject
];

export function getProjectById(id) {
  return PROJECTS.find(p => p.id === id) || null;
}
