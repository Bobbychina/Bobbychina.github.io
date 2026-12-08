/* Local counterfactual: the two-piece salvage bounty must use the existing orb
   reserve. Only the HTTP response for gear.js changes in this child process. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {Readable} = require('node:stream');
const {spawnSync} = require('node:child_process');
const gear = path.resolve(__dirname, '../../../js/game/gear.js');
function variant() {
  const source = fs.readFileSync(gear,'utf8'), old = 'var coins = VS.Shop.earn(game, batches * 5);';
  if (source.split(old).length!==2) throw Error('Salvage payout hook changed');
  return source.replace(old,'var coins = VS.Shop.collectCoins(game, batches * 5);');
}
if (require.main===module) {
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.split('=')));
  if (!/^[ACD]$/.test(args.ids)||!args.seed||!args.out) throw Error('Specify one observed strategy, its seed and out=...');
  const options=(process.env.NODE_OPTIONS ? process.env.NODE_OPTIONS+' ' : '')+'--require "'+__filename.split(path.sep).join('/')+'"';
  const run=spawnSync(process.execPath,[path.join(__dirname,'experiment.cjs'),...process.argv.slice(2)],{env:{...process.env,NODE_OPTIONS:options},stdio:'inherit'});
  if(run.error)throw run.error;
  if(run.status!==0)process.exit(run.status||1);
  const file=path.join(args.out,'campaign-route-'+args.ids+'-'+args.seed+'-'+(args.batch||240),'run.json');
  const meta=JSON.parse(fs.readFileSync(file,'utf8'));
  const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
  meta.experiment.salvageReserve={originalGear:meta.sourceHashes['js/game/gear.js'],effectiveGear:digest(variant()),variantHash:digest(fs.readFileSync(__filename))};
  fs.writeFileSync(file,JSON.stringify(meta,null,2));
} else {
  const stream=fs.createReadStream;
  fs.createReadStream=function(file,...args) {
    if(typeof file==='string' && path.resolve(file)===gear) return Readable.from([variant()]);
    return stream.call(this,file,...args);
  };
}
