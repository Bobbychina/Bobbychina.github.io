import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomInt} from 'node:crypto';
import {BENCHMARK} from '../../../games/tank-arena/core/samples.js';
import {RULES} from '../../../games/tank-arena/core/engine.js';
import {entry,check} from './validation.js';

const LIMIT = 48;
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
      const base = entry(BENCHMARK);
      this.db.prepare('INSERT OR IGNORE INTO scripts VALUES(0,?,?,?)').run(base.name,base.source,base.digest);
      this.db.exec("UPDATE pairs SET status='pending' WHERE status='failed'");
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
      const opponents = db.prepare('SELECT id FROM scripts ORDER BY id').all();
      check(opponents.length <= LIMIT,'本赛季已满，请等待新赛季。',409);
      const id = db.prepare('INSERT INTO scripts(name,source,digest) VALUES(?,?,?)').run(name,source,digest).lastInsertRowid;
      const add = db.prepare('INSERT INTO pairs(a,b) VALUES(?,?)');
      for (const opponent of opponents) add.run(id,opponent.id);
      return {id,name,scheduled:opponents.length * 2};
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
          logs = await this.runner.submit(entries,this.seed,true);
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
    const rows = db.prepare(`WITH games AS (
        SELECT a AS id, sa-sb AS net, winner=0 AS won, winner=1 AS lost, winner=-1 AS draw FROM matches
        UNION ALL
        SELECT b, sb-sa, winner=1, winner=0, winner=-1 FROM matches
      )
      SELECT s.id, s.name, COUNT(g.id) AS played, COALESCE(SUM(won),0) AS wins,
      COALESCE(SUM(draw),0) AS draws, COALESCE(SUM(lost),0) AS losses,
      COALESCE(SUM(net),0) AS net, COALESCE(SUM(3*won+draw),0) AS points
      FROM scripts s LEFT JOIN games g USING(id) WHERE s.id>0 GROUP BY s.id
      ORDER BY points DESC, net DESC, wins DESC, s.id ASC`).all();
    const queues = db.prepare(`SELECT COUNT(*) FILTER(WHERE status='pending') AS pending,
      COUNT(*) FILTER(WHERE status='failed') AS failed FROM pairs`).get();
    return {rows, ...queues, unavailable:!!this.unavailable, capacity:LIMIT};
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
