-- 0.9.5 (difficulty steps and new blocks): stages 1-30 were rebuilt and the generator moved to version 7 (stages 31+).
-- Stored maps for numbered stages are dropped so the server builds them again from the new game code.
-- Today's stages (d*) did not change and stay. Best scores already saved are kept.
DELETE FROM stage_defs WHERE kind IN ('hand', 'gen');
