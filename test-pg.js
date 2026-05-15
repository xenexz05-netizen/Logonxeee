import pg from "pg";
const { Pool } = pg;
const pool = new Pool();

pool.query('SELECT file_id, file_name, file_size FROM files LIMIT 1', (err, res) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(res.rows);
  process.exit(0);
});
