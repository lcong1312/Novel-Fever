import {randomBytes} from 'node:crypto';
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import mysql from 'mysql2/promise';
import {grantEpubAccess} from '../src/epubSchema.js';

const envPath = new URL('../.env',import.meta.url);
let existing;
try { existing = await readFile(envPath,'utf8'); } catch {}
if (existing) throw new Error('Local configuration already exists; refusing to replace database credentials.');
const password = randomBytes(32).toString('hex');
const connection = await mysql.createConnection({host:'127.0.0.1',user:'root',database:'macthu',charset:'utf8mb4'});
try {
  await connection.query("CREATE USER IF NOT EXISTS 'novelfever'@'127.0.0.1' IDENTIFIED BY ?",[password]);
  await connection.query("ALTER USER 'novelfever'@'127.0.0.1' IDENTIFIED BY ?",[password]);
  const result = spawnSync(process.execPath,['src/migrate.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,DB_HOST:'127.0.0.1',DB_USER:'root',DB_PASSWORD:'',DB_NAME:'macthu'},encoding:'utf8'});
  if (result.status !== 0) throw new Error(result.stderr || 'Migration failed');
  for (const name of ['novels','chapters']) await connection.query(`GRANT SELECT ON macthu.${name} TO 'novelfever'@'127.0.0.1'`);
  await grantEpubAccess(connection);
  for (const name of ['nf_users','nf_sessions','nf_library','nf_records','nf_claims','nf_book_stats','nf_daily_views']) {
    await connection.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON macthu.${name} TO 'novelfever'@'127.0.0.1'`);
  }
  await writeFile(envPath,`HOST=127.0.0.1\nPORT=8787\nPUBLIC_URL=https://novel.nexflow.click\nDB_HOST=127.0.0.1\nDB_PORT=3306\nDB_NAME=macthu\nDB_USER=novelfever\nDB_PASSWORD=${password}\n`,{flag:'wx'});
  await mkdir(new URL('../runtime/',import.meta.url),{recursive:true});
  console.log('Created local API configuration and restricted MySQL user.');
} finally { await connection.end(); }
