import bigInt from "big-integer";
import { StringSession } from "telegram/sessions";
import { TelegramClient } from "telegram";
import sqlite3 from 'sqlite3';

const stringSessionStr = require("fs").readFileSync("data/session.txt", "utf8");
const apiId = 29337581;
const apiHash = "57eb7909ae37da4b7f833a696cd93a52";

async function main() {
    const stringSession = new StringSession(stringSessionStr);
    const client = new TelegramClient(stringSession, apiId, apiHash, {
      connectionRetries: 1,
    });
    await client.connect();

    const db = new sqlite3.Database('data/bot.db');
    db.get('SELECT file_id, file_size FROM files LIMIT 1', async (err, row: any) => {
        if (!row) {
            console.error("no row");
            process.exit(1);
        }
        
        db.get('SELECT msg_id, chat_id FROM files WHERE file_id = ?', [row.file_id], async (err, row2: any) => {
            const peer = await client.getInputEntity(row2.chat_id);
            const messages = await client.getMessages(peer, { ids: [Number(row2.msg_id)] });
            const message = messages[0];
            
            console.log("Media class name:", message?.media?.className);

            const chunkSize = 512 * 1024;
            const fileSize = Number(row.file_size);

            try {
                const iterator = client.iterDownload({
                    file: message.media,
                    offset: bigInt(0),
                    requestSize: chunkSize,
                    fileSize: bigInt(fileSize)
                });

                for await (const chunk of iterator) {
                    console.log("Chunk length:", chunk.length);
                    break; // Just test first chunk
                }
                console.log("Success.");
            } catch (e: any) {
                console.error("Error:", e.message);
            }
            process.exit(0);
        });
    });
}
main();
