import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'novelfever',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'macthu',
  charset: 'utf8mb4',
  timezone: 'Z',
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 100,
  supportBigNumbers: true,
  bigNumberStrings: true,
  multipleStatements: false,
});

export async function query(sql, values = [], connection = pool) {
  const [rows] = await connection.execute(sql, values);
  return rows;
}

export async function transaction(fn) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
