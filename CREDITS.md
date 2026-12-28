# Credits

All outside assets are **CC0** (public domain) from [Poly Haven](https://polyhaven.com/license). `scripts/fetch-assets.mjs` downloads and shrinks them.

| Models | |
| --- | --- |
| desk_lamp_arm_01 | https://polyhaven.com/a/desk_lamp_arm_01 |
| bronze_whale_statue | https://polyhaven.com/a/bronze_whale_statue |
| street_lamp_01 | https://polyhaven.com/a/street_lamp_01 |
| covered_car | https://polyhaven.com/a/covered_car |
| fire_hydrant | https://polyhaven.com/a/fire_hydrant |
| metal_trash_can | https://polyhaven.com/a/metal_trash_can |
| modular_fire_escape | https://polyhaven.com/a/modular_fire_escape |
| book_encyclopedia_set_01 | https://polyhaven.com/a/book_encyclopedia_set_01 |
| mantel_clock_01 | https://polyhaven.com/a/mantel_clock_01 |
| modern_arm_chair_01 | https://polyhaven.com/a/modern_arm_chair_01 |
| exterior_aircon_unit | https://polyhaven.com/a/exterior_aircon_unit |
| horse_statue_01 | https://polyhaven.com/a/horse_statue_01 |
| Lantern_01 | https://polyhaven.com/a/Lantern_01 |
| stone_fire_pit | https://polyhaven.com/a/stone_fire_pit |
| throw_pillows_01 | https://polyhaven.com/a/throw_pillows_01 |
| brass_pot_01 | https://polyhaven.com/a/brass_pot_01 |

| Textures | |
| --- | --- |
| wood_table_worn | https://polyhaven.com/a/wood_table_worn |
| dark_wood | https://polyhaven.com/a/dark_wood |
| asphalt_02 | https://polyhaven.com/a/asphalt_02 |
| snow_02 | https://polyhaven.com/a/snow_02 |
| red_brick_03 | https://polyhaven.com/a/red_brick_03 |
| red_bricks_04 | https://polyhaven.com/a/red_bricks_04 |
| factory_brick | https://polyhaven.com/a/factory_brick |
| painted_plaster_wall | https://polyhaven.com/a/painted_plaster_wall |
| worn_plaster_wall | https://polyhaven.com/a/worn_plaster_wall |
| sandstone_blocks_05 | https://polyhaven.com/a/sandstone_blocks_05 |
| concrete_pavement_02 | https://polyhaven.com/a/concrete_pavement_02 |
| wood_floor_worn | https://polyhaven.com/a/wood_floor_worn |
| coral_mud_01 | https://polyhaven.com/a/coral_mud_01 |
| stone_brick_wall_001 | https://polyhaven.com/a/stone_brick_wall_001 |
| roof_slates_03 | https://polyhaven.com/a/roof_slates_03 |
| sand_03 | https://polyhaven.com/a/sand_03 |
| sandstone_cracks | https://polyhaven.com/a/sandstone_cracks |

## Map data

The layout of the Kingston world is derived from **OpenStreetMap**: © OpenStreetMap contributors, available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See https://www.openstreetmap.org/copyright.

| File | What it holds |
| --- | --- |
| src/worlds/kingston/town.ts | The extract itself: 391 building footprints, each reduced to centre, size, turn and storeys. This table is a derived database and is offered under the ODbL. |
| src/worlds/kingston/plan.ts | Positions of the streets, the clock tower, some trees |
| src/worlds/kingston/stauffer.ts, halls.ts | Outlines of the library and the halls along the avenue |
| src/worlds/kingston/furniture.ts, life.ts | Places of bicycle racks, bins and bus stops |

## Map of Chongqing

Contains information from OpenStreetMap, © OpenStreetMap contributors, made available under the Open Database License
(ODbL) 1.0: https://www.openstreetmap.org/copyright . The derived data, positions and sizes of 283 buildings, is in
`src/worlds/chongqing/map.ts` and stays under the ODbL. The places of Hongyadong, the bridge and the banks in
`src/worlds/chongqing/plan.ts` come from the same map.

## Map data

The positions and sizes of the houses around the temple in the Tokyo world come from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The adapted data is in `src/worlds/tokyo/footprints.ts` and stays under the same licence.

The banks of the river, the canal and the two bridges in the Hoi An world come from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The adapted data is in `src/worlds/hoian/plan.ts` and stays under the same licence.
## Map data, New York

The layout of the New York world (widths, blocks and house plots of Times Square) is derived from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The adapted data is in `src/worlds/newyork/plan.ts` and stays under the same licence.

## Map of Copacabana

Contains information from OpenStreetMap, © OpenStreetMap contributors, made available under the Open Database License
(ODbL) 1.0: https://www.openstreetmap.org/copyright . The derived data, positions and sizes of 277 buildings, is in
`src/worlds/rio/map.ts` and stays under the ODbL. The curve of the beach in `src/worlds/rio/plan.ts` and the peaks in
`src/worlds/rio/town.ts` come from the same map.

## The storyteller's voice

The recordings in `src/story/recordings/` were generated with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad (Apache License 2.0), voice `bm_george`. It is an AI voice, not a recording of a person. The model itself is not part of this repository.
