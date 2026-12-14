import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomInt} from 'node:crypto';
import {BENCHMARK,SAMPLES} from '../../../games/tank-arena/core/samples.js';
import {roundMapSeed} from '../../../games/tank-arena/core/maps.js';
import {RULES} from '../../../games/tank-arena/core/engine.js';
import {entry,check} from './validation.js';

const LIMIT = 256;
// The fixtures and their order are part of the season scoring format.
// Negative IDs isolate fixture matches from the old all-vs-all standings.
const FIXTURES = [BENCHMARK,SAMPLES[0],SAMPLES[2],SAMPLES[3]];
export const MATCHES_PER_ENTRY = 2 * FIXTURES.length;
const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 2000;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS season (id INTEGER PRIMARY KEY CHECK (id=1), seed INTEGER, rules INTEGER);
  CREATE TABLE IF NOT EXISTS scripts (
    id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, source TEXT, digest TEXT UNIQUE
  );
  CREATE TABLE IF NOT EXISTS pairs (
    id INTEGER PRIMARY KEY, a INTEGER REFERENCES scripts(id), b INTEGER REFERENCES scripts(id),
    status TEXT DEFAULT 'pending', UNIQUE(a,b)
  );
  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY, pair INTEGER REFERENCES pairs(id),
    a INTEGER REFERENCES scripts(id), b INTEGER REFERENCES scripts(id),
    sa INTEGER, sb INTEGER, winner INTEGER, replay TEXT, UNIQUE(a,b)
  );
  CREATE INDEX IF NOT EXISTS pairs_queue ON pairs(status,id);
  CREATE INDEX IF NOT EXISTS matches_pair ON matches(pair);
`;

export class League {
  running = false;
  stopped = false;
  constructor(file,runner) {
    this.runner = runner;
    if (file !== ':memory:') mkdirSync(dirname(file),{recursive:true});
    this.db = new DatabaseSync(file);
    this.db.exec(schema);
    this.transaction(() => {
      this.db.prepare('INSERT OR IGNORE INTO season VALUES(1,?,?)').run(randomInt(1<<28),RULES);
      const season = this.db.prepare('SELECT * FROM season').get();
      if (season.rules !== RULES) throw new Error('请为新规则选择新的赛季数据库。');
      this.seed = season.seed;
      const insert = this.db.prepare('INSERT OR IGNORE INTO scripts VALUES(?,?,?,?)');
      const fixtureAt = this.db.prepare('SELECT name,digest FROM scripts WHERE id=?');
      for (const [i,sample] of FIXTURES.entries()) {
        const {name,source,digest} = entry(sample);
        const id = -1-i, title = '基准·'+name;
        insert.run(id,title,source,'fixture:'+digest);
        const existing = fixtureAt.get(id);
        if (existing?.name !== title || existing.digest !== 'fixture:'+digest) {
          throw new Error('基准阵容已变更，请创建新的赛季数据库。');
        }
      }
      // Preserve old results/replays but never resume the quadratic queue.
      this.db.exec(`UPDATE pairs SET status='archived' WHERE b>=0 AND status IN ('pending','failed');
        UPDATE pairs SET status='pending' WHERE b<0 AND status='failed';
        INSERT OR IGNORE INTO pairs(a,b)
          SELECT player.id,fixture.id FROM scripts player CROSS JOIN scripts fixture
          WHERE player.id>0 AND fixture.id<0 ORDER BY player.id, fixture.id DESC;`);
    });
    this.processNext();
  }
  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
  enroll(raw) {
    const {name,source,digest} = entry(raw);
    const result = this.transaction(() => {
      const db = this.db;
      const duplicate = db.prepare('SELECT id,name FROM scripts WHERE digest=?').get(digest);
      if (duplicate && duplicate.name === name && duplicate.id > 0) return {id:duplicate.id,name,existing:true};
      check(!duplicate,'该策略已参赛。修改逻辑后可作为新版本报名。',409);
      check(!db.prepare('SELECT id FROM scripts WHERE name=?').get(name),'名称已使用，请换个名字或加上版本号。',409);
      const {count} = db.prepare('SELECT COUNT(*) AS count FROM scripts WHERE id>0').get();
      check(count < LIMIT,'本赛季已满，请等待新赛季。',409);
      const id = db.prepare('INSERT INTO scripts(id,name,source,digest) VALUES((SELECT COALESCE(MAX(id),0)+1 FROM scripts WHERE id>0),?,?,?)').run(name,source,digest).lastInsertRowid;
      const add = db.prepare('INSERT INTO pairs(a,b) VALUES(?,?)');
      for (let i=0;i<FIXTURES.length;i++) add.run(id,-1-i);
      return {id,name,scheduled:MATCHES_PER_ENTRY};
    });
    this.processNext();
    return result;
  }
  async processNext() {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      while (!this.stopped) {
        const pair = this.db.prepare("SELECT * FROM pairs WHERE status='pending' ORDER BY id LIMIT 1").get();
        if (!pair) break;
        const lookup = this.db.prepare('SELECT name,source FROM scripts WHERE id=?');
        const entries = [lookup.get(pair.a),lookup.get(pair.b)];
        let logs;
        try {
          // Every entrant faces a given fixture on the same generated layouts.
          logs = await this.runner.submit(entries,roundMapSeed(this.seed,-pair.b),true);
        } catch {
          if (this.stopped) break;
          this.db.prepare("UPDATE pairs SET status='failed' WHERE id=?").run(pair.id);
          continue;
        }
        if (this.stopped) break;
        this.transaction(() => {
          const add = this.db.prepare('INSERT INTO matches(pair,a,b,sa,sb,winner,replay) VALUES(?,?,?,?,?,?,?)');
          const [a,b] = [pair.a,pair.b];
          logs.forEach((log,i) => add.run(pair.id,i?b:a,i?a:b,...log.scores,log.winner,JSON.stringify(log)));
          this.db.prepare("UPDATE pairs SET status='done' WHERE id=?").run(pair.id);
        });
      }
    } catch (err) {
      this.unavailable = true;
      console.error('排位数据写入失败',err.code ?? 'database');
    } finally { this.running = false; }
  }
  standings() {
    const db = this.db;
    const rows = db.prepare(`WITH ranked AS (
        SELECT m.a,m.b,m.sa,m.sb,m.winner FROM matches m JOIN pairs p ON p.id=m.pair WHERE p.b<0
      ), games AS (
        SELECT a AS id, sa-sb AS net, winner=0 AS won, winner=1 AS lost, winner=-1 AS draw FROM ranked WHERE a>0
        UNION ALL
        SELECT b, sb-sa, winner=1, winner=0, winner=-1 FROM ranked WHERE b>0
      )
      SELECT s.id, s.name, COUNT(g.id) AS played, COALESCE(SUM(won),0) AS wins,
      COALESCE(SUM(draw),0) AS draws, COALESCE(SUM(lost),0) AS losses,
      COALESCE(SUM(net),0) AS net, COALESCE(SUM(3*won+draw),0) AS points
      FROM scripts s LEFT JOIN games g USING(id) WHERE s.id>0 GROUP BY s.id
      ORDER BY (played=?) DESC, points DESC, net DESC, wins DESC, s.id ASC`).all(MATCHES_PER_ENTRY);
    let rank=0;
    for (const row of rows) row.rank=row.played===MATCHES_PER_ENTRY?++rank:null;
    const queues = db.prepare(`SELECT COUNT(*) FILTER(WHERE status='pending') AS pending,
      COUNT(*) FILTER(WHERE status='failed') AS failed FROM pairs WHERE b<0`).get();
    return {rows, ...queues, unavailable:!!this.unavailable, capacity:LIMIT,matchesPerEntry:MATCHES_PER_ENTRY};
  }
  history(script = 0, before = 0) {
    return this.db.prepare(`SELECT m.id, sa,sb,winner, x.name AS a,y.name AS b
      FROM matches m JOIN scripts x ON x.id=m.a JOIN scripts y ON y.id=m.b
      WHERE (?=0 OR m.a=? OR m.b=?) AND (?=0 OR m.id<?) ORDER BY m.id DESC LIMIT 20`)
      .all(script,script,script,before,before);
  }
  replay(id) {
    const row = this.db.prepare('SELECT replay FROM matches WHERE id=?').get(id);
    check(row,'找不到这场比赛。',404);
    return JSON.parse(row.replay);
  }
  close() {
    this.stopped = true;
    this.db.close();
  }
}
