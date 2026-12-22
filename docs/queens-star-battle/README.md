# Queens Star Battle

One 7×7 puzzle per UTC date. Only the current regions and the caller's own progress are available to the client. The private release kit contains the generator, schedule and database changes. Install and verify the backend before enabling the game.

Each layout grows seven connected regions around a legal placement. A separate exhaustive check enumerates all permutations of seven columns with no consecutive columns one apart, retaining only assignments covering all seven regions. The count must equal one. Rotations, reflections and relabelings share one canonical signature.

Difficulty measures parallel elimination passes. For each row, column and region, remove each cell incompatible with every remaining candidate in that unit. Apply all deductions together and repeat. Reject boards that stall before seven cells remain. This proves a deduction path, but the pass count is not a human difficulty rating. Playtest a range of grades before release.
