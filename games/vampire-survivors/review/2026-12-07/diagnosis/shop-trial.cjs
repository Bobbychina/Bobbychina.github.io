/* E-only paired experiment. At each visit E still buys at most one item, chooses
   randomly and never pays for a reroll. Only the visit interval changes. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const game=path.resolve(__dirname,'../../..');
const probe=path.join(game,'review/2026-12-06/probe.js');
function variant(source) {
  const old="shopDue+=cfg.id==='E'?24:";
  if(source.split(old).length!==2)throw Error('E shop clock hook changed');
  return source.replace(old,"shopDue+=cfg.id==='E'?4:");
}
if(require.main===module) {
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.split('=')));
  if(args.ids!=='E'||!args.seed||!args.out)throw Error('Specify ids=E seed=... out=...');
  const options=(process.env.NODE_OPTIONS ? process.env.NODE_OPTIONS+' ' : '')+'--require "'+__filename.split(path.sep).join('/')+'"';
  const run=spawnSync(process.execPath,[path.join(__dirname,'experiment.cjs'),...process.argv.slice(2)],{env:{...process.env,NODE_OPTIONS:options},stdio:'inherit'});
  if(run.error)throw run.error;
  if(run.status!==0)process.exit(run.status||1);
  const folder=path.join(args.out,'campaign-route-E-'+args.seed+'-'+(args.batch||240));
  const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
  const key=path.join(folder,'run.json'),meta=JSON.parse(fs.readFileSync(key,'utf8'));
  const source=variant(fs.readFileSync(probe,'utf8'));
  const applied=args.assist==='1'?source.replace("novice=cfg.id==='E',",'novice=false,'):source;
  meta.experiment.shopClock={oldSeconds:24,newSeconds:4,variantHash:hash(fs.readFileSync(__filename)),effectiveProbeHash:hash(applied)};
  fs.writeFileSync(key,JSON.stringify(meta,null,2));
} else {
  const read=fs.readFileSync;
  fs.readFileSync=function(file,encoding,...rest) {
    const data=read.call(this,file,encoding,...rest);
    return typeof file==='string' && path.resolve(file)===probe && encoding==='utf8' ? variant(data) : data;
  };
}
