import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
for (const folder of ['../server/','./','../../../games/tank-arena/']) {
  const path=fileURLToPath(new URL(folder,import.meta.url));
  for(const file of readdirSync(path,{recursive:true})) {
    if (!/\.m?js$/.test(file)) continue;
    const checked=spawnSync(process.execPath,['--check',join(path,file)],{stdio:'inherit'});
    if (checked.status!==0) process.exit(1);
  }
}
console.log('Tank Arena JavaScript syntax OK');
