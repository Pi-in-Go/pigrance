// Pre-extracted Legacy voxel pig head adapted for Lumon Studio.
// Provenance: Extracted from Pi-in-Go/PiG-platform games/legacy/js/bodies.js & voxels.js
// (Copyright Michael Kinsy, SPDX-License-Identifier: MIT; see assets/legacy-LICENSE.txt).
// The head is rotated 180 deg around Y from Legacy (-Z front) to face POSITIVE Z (+Z),
// centered at (0, 0, 0), and scaled to approx. 0.48 m wide/tall.

export interface GlassesFit {
  readonly y: number;
  readonly z: number;
  readonly eyeX: number;
  readonly lensW: number;
  readonly lensH: number;
  readonly templeX: number;
  readonly templeZ: number;
  readonly frame: string;
}

export interface VoxelHeadSpec {
  readonly source: string;
  readonly size: readonly [number, number, number];
  readonly unit: number;
  readonly center: readonly [number, number, number];
  readonly palette: readonly string[];
  readonly glow: readonly number[];
  readonly rle: string;
  readonly glasses: GlassesFit;
}

export const PIG_HEAD: VoxelHeadSpec = {
  source: "games/legacy/js/bodies.js:pigHead (PiG logo voxel head)",
  size: [12, 11, 10],
  unit: 0.041,
  center: [6, 5.5, 5],
  palette: ["#48a482", "#17141c", "#82dbba", "#fefefe", "#65bf9f", "#33785f"],
  glow: [],
  rle: ".10a.84a.10a26.10a.84a.10a26.10a.84a.10a26.10a.84a.10a2.b2ab2.b2ab2.4b2.4b2.10a.84a.10a2.b2ab2.b2ab2.4b2.4b2.10a.84a.10a26.10a.84a.10a26.10a.37a2c6a2c3adb4abd4a2d4a2d5ae4ae3a.10a53.4f7.6f7.4f104.4f8.b2fb8.4f76.",
  glasses: {
    y: 0.045,
    z: 0.168,
    eyeX: 0.102,
    lensW: 0.115,
    lensH: 0.095,
    templeX: 0.252,
    templeZ: -0.02,
    frame: "#181b20",
  },
};
