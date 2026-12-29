'use strict';
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = path.join(__dirname, '../games/alan/src');

function campaign() {
  const world = vm.createContext({ console });
  world.window = world;
  function script(name) {
    vm.runInContext(fs.readFileSync(path.join(src, name+'.js'), 'utf8'), world, { filename:name });
  }
  for (const name of ['snow-pass', 'river-road', 'river-combat', 'river-ui', 'river-motion', 'river-art', 'snow-art', 'story-content',
    'snow-story', 'river-story', 'story-timeline']) script(name);
  // The game calls the story installer before its document-free exit. Capture the
  // class here so tests use the page's engine and level array, not the old LAN build.
  let Game;
  world.InkStoryDirector = { install(Type) { Game = Type; } };
  script('legacy-runtime');
  script('story-director');
  world.InkStoryDirector.install(Game);
  world.InkRiverCombat.install(Game);
  world.InkRiverRoad.install(Game);
  return { Game, world };
}
module.exports = campaign;
