// Ownership is independent of the visible source label. Updating a shared
// title never transfers ownership to the account appending chapters.
export const epubSchema = `CREATE TABLE IF NOT EXISTS nf_epub_books (
  novel_id INT PRIMARY KEY,
  owner_id INT UNSIGNED DEFAULT NULL,
  FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES nf_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

export async function ensureUserRole(connection) {
  const [rows] = await connection.query("SHOW COLUMNS FROM nf_users LIKE 'role'");
  if (!rows.length)
    await connection.query(
      'ALTER TABLE nf_users ADD COLUMN `role` TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER isactive',
    );
}

export async function grantEpubAccess(connection, database = 'macthu', user = 'novelfever') {
  if (!/^\w+$/.test(database) || !/^\w+$/.test(user)) throw new Error('Invalid deployment identifier');
  const account = `'${user}'@'127.0.0.1'`;
  await connection.query(`GRANT SELECT, INSERT ON ${database}.nf_epub_books TO ${account}`);
  // Only expose deletes through this filtered, updatable view. In particular,
  // a source label added by append/replace does not authorize deleting a novel.
  await connection.query(`CREATE OR REPLACE ALGORITHM=MERGE SQL SECURITY DEFINER
    VIEW ${database}.nf_deletable_epubs AS
    SELECT n.id FROM ${database}.novels n
    WHERE n.source='Import Epub' AND EXISTS
      (SELECT 1 FROM ${database}.nf_epub_books e WHERE e.novel_id=n.id)`);
  await connection.query(`GRANT SELECT, DELETE ON ${database}.nf_deletable_epubs TO ${account}`);
  await connection.query(`GRANT INSERT (slug,title,author,description,source,total_chapters,source_total,last_pos,chapters_saved,added_at,last_sync),
    UPDATE (description,genres,status,cover_path,source,total_chapters,source_total,last_pos,chapters_saved,last_sync)
    ON ${database}.novels TO ${account}`);
  await connection.query(
    `GRANT INSERT (novel_id,pos,title,content,words,fetched_at),DELETE ON ${database}.chapters TO ${account}`,
  );
}
