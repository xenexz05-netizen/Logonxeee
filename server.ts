import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { TelegramClient, Api } from "telegram";
import { StringSession } from "telegram/sessions";
import dotenv from "dotenv";
import mime from "mime-types";
import { NewMessage, NewMessageEvent } from "telegram/events";
import fs from "fs";
import { Pool } from "pg";

import bigInt from "big-integer";

dotenv.config();

// Simple JSON DB as fallback
const DB_PATH = "./database.json";
let dbData: {
  messages: Record<string, any>;
  users: Record<string, any>;
  push_info: any[];
  config: {
    session?: string;
  };
} = {
  messages: {},
  users: {},
  push_info: [],
  config: {},
};

function loadJSONDB() {
  if (fs.existsSync(DB_PATH)) {
    try {
      dbData = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
      if (!dbData.config) dbData.config = {};
    } catch (e) {
      console.error("Failed to load JSON DB, starting fresh");
    }
  }
}

function saveJSONDB() {
  fs.writeFileSync(DB_PATH, JSON.stringify(dbData, null, 2));
}

loadJSONDB();

// PostgreSQL Setup
const DATABASE_URL = process.env.DATABASE_URL;
let pool: Pool | null = null;

if (DATABASE_URL) {
  console.log("🐘 PostgreSQL URL detected. Using SQL database.");
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
  });
} else {
  console.log("📁 No DATABASE_URL detected. Using JSON database.");
}

async function initDB() {
  if (!pool) return;
  try {
    // Attempt a quick connection test
    const client = await pool.connect();
    try {
      console.log("🐘 Connected to PostgreSQL. Initializing tables...");
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          is_banned BOOLEAN DEFAULT FALSE,
          is_premium BOOLEAN DEFAULT FALSE
        );
        CREATE TABLE IF NOT EXISTS files (
          id TEXT PRIMARY KEY,
          msg_id BIGINT,
          chat_id TEXT,
          file_name TEXT,
          file_size BIGINT,
          mime_type TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS push_info (
          id SERIAL PRIMARY KEY,
          type TEXT,
          content TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS bot_config (
          key TEXT PRIMARY KEY,
          value TEXT
        );
      `);
      console.log("✅ PostgreSQL tables initialized successfully.");
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error("❌ PostgreSQL Connection Error:", err.message || err);
    if (err.code === 'EAI_AGAIN') {
      console.error("💡 Hint: This usually means the hostname in your DATABASE_URL cannot be resolved. Double-check your connection string.");
    }
    console.warn("⚠️ Falling back to JSON database (database.json) for this session.");
    pool = null;
  }
}

// DB Interface Abstraction
const db = {
  async getConfig(key: string): Promise<string | undefined> {
    if (pool) {
      try {
        const res = await pool.query('SELECT value FROM bot_config WHERE key = $1', [key]);
        return res.rows[0]?.value;
      } catch (e) { return dbData.config[key as keyof typeof dbData.config]; }
    }
    return dbData.config[key as keyof typeof dbData.config];
  },
  async setConfig(key: string, value: string) {
    if (pool) {
      try {
        await pool.query('INSERT INTO bot_config (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
      } catch (e) { 
        (dbData.config as any)[key] = value;
        saveJSONDB();
      }
    } else {
      (dbData.config as any)[key] = value;
      saveJSONDB();
    }
  },
  async getFile(id: string) {
    if (pool) {
      try {
        const res = await pool.query('SELECT * FROM files WHERE id = $1', [id]);
        return res.rows[0];
      } catch (e) { return dbData.messages[id]; }
    }
    return dbData.messages[id];
  },
  async saveFile(id: string, data: any) {
    if (pool) {
      try {
        await pool.query(
          'INSERT INTO files (id, msg_id, chat_id, file_name, file_size, mime_type, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO UPDATE SET msg_id = EXCLUDED.msg_id, chat_id = EXCLUDED.chat_id, file_name = EXCLUDED.file_name, file_size = EXCLUDED.file_size, mime_type = EXCLUDED.mime_type',
          [id, data.msg_id, data.chat_id, data.file_name, data.file_size, data.mime_type, data.created_at]
        );
      } catch (e) {
        dbData.messages[id] = data;
        saveJSONDB();
      }
    } else {
      dbData.messages[id] = data;
      saveJSONDB();
    }
  },
  async getUser(id: string) {
    if (pool) {
      try {
        const res = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
        return res.rows[0];
      } catch (e) { return dbData.users[id]; }
    }
    return dbData.users[id];
  },
  async saveUser(id: string, data: any) {
    if (pool) {
      try {
        await pool.query(
          'INSERT INTO users (id, username, created_at, is_banned, is_premium) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, is_banned = EXCLUDED.is_banned, is_premium = EXCLUDED.is_premium',
          [id, data.username, data.created_at, data.is_banned || false, data.is_premium || false]
        );
      } catch (e) {
        dbData.users[id] = data;
        saveJSONDB();
      }
    } else {
      dbData.users[id] = data;
      saveJSONDB();
    }
  },
  async getPushInfo() {
    if (pool) {
      try {
        const res = await pool.query('SELECT * FROM push_info ORDER BY created_at DESC LIMIT 1');
        return res.rows[0];
      } catch (e) { return dbData.push_info[dbData.push_info.length - 1]; }
    }
    return dbData.push_info[dbData.push_info.length - 1];
  },
  async addPushInfo(type: string, content: string) {
    if (pool) {
      try {
        await pool.query('INSERT INTO push_info (type, content) VALUES ($1, $2)', [type, content]);
      } catch (e) {
        dbData.push_info.push({ type, content, created_at: new Date().toISOString() });
        saveJSONDB();
      }
    } else {
      dbData.push_info.push({ type, content, created_at: new Date().toISOString() });
      saveJSONDB();
    }
  }
};

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION:", err);
});
process.on("unhandledRejection", (reason, promise) => {
  console.error("UNHANDLED REJECTION:", reason);
});

console.log("Current working directory:", process.cwd());

const app = express();
const PORT = 3000;

// Simple log buffer for debugging
const logs: string[] = [];
const originalLog = console.log;
const originalError = console.error;
console.log = (...args) => {
  const msg = `[LOG] ${args.join(" ")}`;
  logs.push(msg);
  if (logs.length > 200) logs.shift();
  try { fs.appendFileSync("./server.log", msg + "\n"); } catch (e) {}
  originalLog(...args);
};
console.error = (...args) => {
  const msg = `[ERR] ${args.join(" ")}`;
  logs.push(msg);
  if (logs.length > 200) logs.shift();
  try { fs.appendFileSync("./server.log", msg + "\n"); } catch (e) {}
  originalError(...args);
};

const API_ID = Number(process.env.API_ID);
const API_HASH = (process.env.API_HASH || "").trim();
const BOT_TOKEN = (process.env.BOT_TOKEN || "").trim();
const ADMIN_ID = (process.env.ADMIN_ID || "").trim();
const LOG_CHANNEL_ID = (process.env.LOG_CHANNEL_ID || "").trim();
const FORCE_SUB_CHANNEL_ID = (process.env.FORCE_SUB_CHANNEL_ID || "").trim();
const JOIN_LINK = (process.env.JOIN_LINK || "").trim();
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, "");

let client: TelegramClient;

async function isSubscribed(userId: string) {
  if (!FORCE_SUB_CHANNEL_ID) return true;
  try {
    const channel = await client.getEntity(FORCE_SUB_CHANNEL_ID);
    await client.invoke(
      new Api.channels.GetParticipant({
        channel: channel,
        participant: userId,
      })
    );
    return true;
  } catch (e: any) {
    if (e.errorMessage === "USER_NOT_PARTICIPANT") return false;
    if (e.errorMessage === "CHAT_ADMIN_REQUIRED" || e.errorMessage === "CHANNEL_PRIVATE") return true;
    return false;
  }
}

async function startBot() {
  console.log("Preparing Telegram Client...");
  const session = await db.getConfig("session");
  client = new TelegramClient(new StringSession(session || ""), API_ID, API_HASH, {
    connectionRetries: 5,
  });

  try {
    if (!BOT_TOKEN) {
      console.error("❌ BOT_TOKEN is missing. Bot cannot start.");
      return;
    }

    await client.start({ botAuthToken: BOT_TOKEN });

    const sessionString = client.session.save() as any;
    if (session !== sessionString) {
      await db.setConfig("session", sessionString);
      console.log("💾 Session saved.");
    }

    console.log("✅ Bot is successfully started.");
    const me = (await client.getMe()) as any;
    console.log(`Connected as: @${me.username} (${me.id})`);
  } catch (e: any) {
    console.error("❌ Failed to start Telegram client:", e.stack || e.message || e);
    return;
  }

  client.addEventHandler(async (event: any) => {
    try {
      if (!(event instanceof NewMessageEvent) && !(event.message && !event.queryId)) return;

      const message = event.message;
      if (!message) return;

      const text = message.text;
      const senderId = message.senderId?.toString();
      if (!senderId) return;

      if (text === "/p" || text === "/ping" || text === "/test") {
        await client.sendMessage(senderId, { message: "✅ Bot is online!" });
        return;
      }

      if (text === "/start") {
        await message.reply({ message: "👋 Welcome to FileZen Bot!\n\nSend me any file and I'll provide you with high-speed links." });
        return;
      }

      // User Registration
      let user = await db.getUser(senderId);
      if (!user) {
        user = {
          username: null,
          created_at: new Date().toISOString(),
          is_banned: false,
          is_premium: false
        };
        try {
          const sender = (await message.getSender()) as any;
          if (sender?.username) user.username = sender.username;
        } catch {}
        await db.saveUser(senderId, user);
      }

      const subscribed = await isSubscribed(senderId);
      if (!subscribed) {
        let joinUrl = JOIN_LINK || (FORCE_SUB_CHANNEL_ID.startsWith("@") ? `https://t.me/${FORCE_SUB_CHANNEL_ID.substring(1)}` : "");
        await client.sendMessage(senderId, {
          message: "❌ You must join our channel to use this bot!",
          buttons: [
            [new Api.KeyboardButtonUrl({ text: "Join Channel", url: joinUrl })],
            [new Api.KeyboardButtonCallback({ text: "Verify Status", data: Buffer.from("verify_sub") })],
          ],
        } as any);
        return;
      }

      if (text === "/me" || text === "/id") {
        const u = await db.getUser(senderId);
        const info = `👤 **Your Profile**\n\n🆔 **Your ID:** \`${senderId}\`\n👤 **Username:** @${u?.username || "N/A"}\n🚫 **Banned:** \`${u?.is_banned ? "TRUE" : "FALSE"}\`\n💎 **Premium:** \`${u?.is_premium ? "TRUE" : "FALSE"}\``;
        await message.reply({ message: info, parseMode: "markdown" });
        return;
      }

      // Admin Commands
      if (senderId === ADMIN_ID) {
        if (text?.startsWith("/goforuser")) {
          const parts = text.split(" ");
          let target = parts[1]; // Can be ID or @username
          
          if (!target && message.replyTo) {
            const rm = await message.getReplyMessage();
            target = rm.senderId?.toString();
          }

          if (!target) {
            await message.reply({ message: "❌ Usage: `/goforuser <id|@username>` or reply to a user's message." });
            return;
          }

          let u = await db.getUser(target);

          // If not found by ID, try searching users for username
          if (!u) {
            const username = target.startsWith("@") ? target.substring(1).toLowerCase() : target.toLowerCase();
            if (pool) {
              try {
                const res = await pool.query('SELECT * FROM users WHERE LOWER(username) = $1 OR id = $2', [username, target]);
                u = res.rows[0];
                if (u) target = u.id;
              } catch (e) {
                console.error("[Admin] SQL query error in goforuser:", e);
              }
            } else {
              const foundId = Object.keys(dbData.users).find(id => 
                dbData.users[id].username?.toLowerCase() === username || id === target
              );
              if (foundId) {
                 u = dbData.users[foundId];
                 target = foundId;
              }
            }
          }

          if (u) {
            const summary = `👤 **User Profile**\n\n🆔 **ID:** \`${target}\`\n👤 **Username:** @${u.username || "N/A"}\n📅 **Join:** \`${new Date(u.created_at).toLocaleDateString()}\`\n🚫 **Banned:** \`${u.is_banned ? "TRUE" : "FALSE"}\`\n💎 **Premium:** \`${u.is_premium ? "TRUE" : "FALSE"}\``;
            await message.reply({ message: summary, parseMode: "markdown" });
          } else {
            await message.reply({ message: `❌ User \`${target}\` not found in database.` });
          }
          return;
        }

        if (text?.startsWith("/pushinfo")) {
          const content = text.split(" ").slice(1).join(" ");
          if (content) {
            await db.addPushInfo("text", content);
            await message.reply({ message: "✅ Announcement updated." });
          } else {
            await message.reply({ message: "❌ Usage: `/pushinfo <message>`" });
          }
          return;
        }
      }

      // File processing
      if (message.media) {
        const media = message.media as any;
        let fileName = "file";
        let fileSize = 0;
        let mimeType = "application/octet-stream";

        if (media.document) {
          fileSize = Number(media.document.size);
          mimeType = media.document.mimeType;
          const attr = media.document.attributes.find((a: any) => a instanceof Api.DocumentAttributeFilename);
          if (attr) fileName = attr.fileName;
        } else if (media.photo) {
          fileName = "photo.jpg";
          mimeType = "image/jpeg";
        }

        const fileId = Math.random().toString(36).substring(2, 15);
        await db.saveFile(fileId, {
          msg_id: message.id,
          chat_id: message.chatId?.toString(),
          file_name: fileName,
          file_size: fileSize,
          mime_type: mimeType,
          created_at: new Date().toISOString(),
        });

        if (LOG_CHANNEL_ID) {
          try {
            await client.forwardMessages(LOG_CHANNEL_ID, {
              messages: [message.id],
              fromPeer: message.chatId!,
            });
          } catch {}
        }

        const downloadLink = `${APP_URL}/download/${fileId}`;
        const streamLink = `${APP_URL}/watch/${fileId}`;

        console.log(`[Bot] File received: ${fileName} (${fileSize} bytes) -> ID: ${fileId}`);

        await message.reply({
          message: `📂 **File Name:** \`${fileName}\`\n📏 **Size:** \`${(fileSize / (1024 * 1024)).toFixed(2)} MB\`\n\n🔗 **Download:**\n[Click to Download](${downloadLink})\n\n📺 **Watch:**\n[Click to Stream](${streamLink})`,
          parseMode: "markdown",
          buttons: [
            [new Api.KeyboardButtonUrl({ text: "🚀 Download", url: downloadLink })],
            [new Api.KeyboardButtonUrl({ text: "🎬 Watch Online", url: streamLink })]
          ]
        } as any);
      }
    } catch (e: any) {
      console.error("[Handler] Error:", e.stack || e.message || e);
    }
  }, new NewMessage({}));

  client.addEventHandler(async (event: any) => {
    if (!(event instanceof Api.UpdateBotCallbackQuery)) return;
    const data = event.data.toString();
    if (data === "verify_sub") {
      const sub = await isSubscribed(event.userId.toString());
      await client.invoke(new Api.messages.SetBotCallbackAnswer({
        queryId: event.queryId,
        message: sub ? "✅ Verified!" : "❌ Still not joined!",
        alert: true
      }));
    }
  });
}

async function setupServer() {
  app.options("*", (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Range");
    res.status(200).end();
  });

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));

  app.get("/api/pushinfo", async (req, res) => {
    const info = await db.getPushInfo();
    res.setHeader("Content-Type", "text/plain");
    res.send(info ? info.content : "No announcements at this time.");
  });

  app.get("/api/file-info/:id", async (req, res) => {
    const file = await db.getFile(req.params.id);
    res.json(file || null);
  });

  const handleFileRequest = async (req: express.Request, res: express.Response, isDownload: boolean) => {
    const fileId = req.params.id;
    const file = await db.getFile(fileId);

    if (!file) return res.status(404).send("File not found");

    try {
      const msgId = Number(file.msg_id);
      const chatId = file.chat_id;
      
      let peer: any;
      try {
        peer = await client.getInputEntity(chatId);
      } catch {
        try {
          const numId = BigInt(chatId);
          peer = await client.getInputEntity(numId);
        } catch {
          return res.status(500).send(
            "Cannot resolve chat entity. Ensure the bot is a member of the source chat."
          );
        }
      }

      const messages = await client.getMessages(peer, { ids: [msgId] });
      const message = messages[0];

      if (!message || !message.media) return res.status(404).send("Media not found");

      const fileSize = Number(file.file_size);
      const range = req.headers.range;

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "Range");
      res.setHeader("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges");
      res.setHeader("Cache-Control", "no-cache, no-store");
      res.setHeader("Accept-Ranges", "bytes");

      if (isDownload) res.setHeader("Content-Disposition", `attachment; filename="${file.file_name}"`);
      res.setHeader("Content-Type", file.mime_type || "application/octet-stream");

      let start = 0, end = fileSize - 1;

      if (isDownload && !range && fileSize > 0) {
        start = 0;
        end = fileSize - 1;
        res.setHeader("Content-Length", fileSize);
        res.status(200);
      } else if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        start = parseInt(parts[0], 10);
        end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      }

      const total = (end - start) + 1;
      if (fileSize > 0) {
        res.setHeader("Content-Length", total);
      }

      console.log(`[Stream] Requesting file ${fileId} | Msg: ${msgId} | Chat: ${chatId}`);
      console.log(`[Stream] Serving ${isDownload ? "Download" : "Stream"}: ${start}-${end}/${fileSize} (${total} bytes)`);

      const isPhoto = !!(message.media as any).photo;
      const isDocument = !!(message.media as any).document;
      if (!isPhoto && !isDocument) {
        return res.status(400).send("Unsupported media type");
      }

      let fileLocation: any;
      if (isDocument) {
        const doc = (message.media as any).document;
        fileLocation = new Api.InputDocumentFileLocation({
          id: doc.id,
          accessHash: doc.accessHash,
          fileReference: doc.fileReference,
          thumbSize: "",
        });
      } else {
        const photo = (message.media as any).photo;
        const photoSizes = photo.sizes;
        const largest = photoSizes[photoSizes.length - 1];
        fileLocation = new Api.InputPhotoFileLocation({
          id: photo.id,
          accessHash: photo.accessHash,
          fileReference: photo.fileReference,
          thumbSize: largest.type,
        });
      }

      const CHUNK_SIZE = 1024 * 1024; // 1MB
      const alignedStart = Math.floor(start / CHUNK_SIZE) * CHUNK_SIZE;

      const iterator = client.iterDownload({
        file: fileLocation,
        offset: bigInt(alignedStart),
        limit: Math.ceil((end - alignedStart + 1) / CHUNK_SIZE),
        requestSize: CHUNK_SIZE,
      });

      let bytesSent = 0;
      let skipBytes = start - alignedStart;

      try {
        for await (const chunk of iterator) {
          if (res.destroyed) break;
          let toWrite = Buffer.from(chunk);

          if (skipBytes > 0) {
            toWrite = toWrite.slice(skipBytes);
            skipBytes = 0;
          }

          const remaining = total - bytesSent;
          if (toWrite.length > remaining) {
            toWrite = toWrite.slice(0, remaining);
          }

          const ok = res.write(toWrite);
          bytesSent += toWrite.length;

          if (!ok) await new Promise(r => res.once("drain", r));
          if (bytesSent >= total) break;
        }
        res.end();
      } catch (innerError: any) {
        console.error("[Stream] Iterator error:", innerError);
        if (!res.headersSent) res.status(500).send("Stream interrupted");
        else res.end();
      }
    } catch (e: any) {
      console.error("Stream error detail:", e);
      if (!res.headersSent) res.status(500).send("Error: " + (e.message || "Unknown stream error"));
    }
  };

  app.get("/api/stream/:id", (req, res) => handleFileRequest(req, res, false));

  app.get("/api/debug-query", async (req, res) => {
    try {
      if (pool) {
        const result = await pool.query("SELECT id, file_size FROM files LIMIT 5");
        res.json({ rows: result.rows });
      } else {
        const rows = Object.entries(dbData.messages)
          .slice(0, 5)
          .map(([id, v]: any) => ({ id, file_size: v.file_size }));
        res.json({ rows });
      }
    } catch (e: any) {
      res.json({ error: e.message });
    }
  });

  app.get("/api/system-status", (req, res) => {
    res.json({
      env: {
        DATABASE_URL: !!DATABASE_URL,
        POOL_ACTIVE: !!pool,
        LOG_CHANNEL: !!LOG_CHANNEL_ID,
        ADMIN_ID: !!ADMIN_ID,
      },
      bot_connected: client?.connected || false,
      logs: logs
    });
  });

  app.get("/download/:id", (req, res) => handleFileRequest(req, res, true));

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

async function main() {
  await initDB();
  await setupServer();
  await startBot();
}

main().catch(e => console.error("FATAL:", e));

