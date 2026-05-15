import sqlite3 from 'sqlite3';
const db = new sqlite3.Database('data/bot.db');
db.all('SELECT file_id, file_size FROM files LIMIT 1', (err, rows) => {
  console.log(JSON.stringify(rows));
});
