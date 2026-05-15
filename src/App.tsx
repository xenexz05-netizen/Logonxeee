import { BrowserRouter, Routes, Route, useParams, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Download, Play, MessageCircle, ExternalLink, HardDrive, FileText, ImageIcon, Music, AlertTriangle } from "lucide-react";

interface FileInfo {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string;
}

interface PushInfo {
  type: string;
  content: string;
  url?: string;
}

const Branding = () => (
  <div className="fixed top-8 left-8 z-50 flex flex-col gap-0 select-none font-brand">
    <div className="text-[22px] md:text-[26px] font-black tracking-tight leading-none flex items-center pr-4">
      <span className="text-white">File</span>
      <span className="text-neon-green neon-glow-green">2Link</span>
      <span className="text-white">Bot</span>
    </div>
    <div className="text-[14px] md:text-[16px] font-bold tracking-tight leading-none mt-1 flex items-center">
      <span className="text-neon-red neon-glow-red">Prime</span>
      <span className="text-white px-0.5">Auto</span>
      <span className="text-neon-blue neon-glow-blue">Botz</span>
    </div>
  </div>
);

const Footer = () => (
  <footer className="fixed bottom-6 left-0 right-0 z-50 flex justify-center items-center gap-6 text-[11px] font-mono tracking-widest font-bold">
    <a 
      href="https://t.me/takezo_5" 
      target="_blank" 
      rel="noreferrer"
      className="transition-all hover:scale-105"
    >
      <span className="text-white">tak</span>
      <span className="text-neon-green neon-glow-green">ezo_5</span>
    </a>
    <div className="w-[1px] h-3 bg-white/20" />
    <a 
      href="https://t.me/PrimeAutoBotz" 
      target="_blank" 
      rel="noreferrer"
      className="transition-all hover:scale-105"
    >
      <span className="text-neon-red neon-glow-red">Prime</span>
      <span className="text-white px-0.5">Auto</span>
      <span className="text-neon-blue neon-glow-blue">Botz</span>
    </a>
  </footer>
);

const StreamPage = () => {
  const { id } = useParams();
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const [pushInfo, setPushInfo] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [infoRes, pushRes] = await Promise.all([
          fetch(`/api/file-info/${id}`),
          fetch("/api/pushinfo")
        ]);
        const infoData = await infoRes.json();
        const pushData = await pushRes.text();
        
        if (infoData) setFileInfo(infoData);
        setPushInfo(pushData);
      } catch (err) {
        console.error("Fetch error:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-12 h-12 border-4 border-neon-green/20 border-t-neon-green rounded-full animate-spin" />
    </div>
  );

  if (!fileInfo) return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-6">
      <AlertTriangle className="w-16 h-16 text-neon-red" />
      <h1 className="text-2xl font-bold font-brand">MEDIA NOT FOUND</h1>
      <p className="text-white/40 max-w-sm">The file requested does not exist or has been removed from our servers.</p>
      <Link to="/" className="text-neon-green border border-neon-green/30 px-6 py-2 rounded-full font-bold hover:bg-neon-green/10 transition-all uppercase text-xs tracking-widest">
        Go Home
      </Link>
    </div>
  );

  const fileType = fileInfo.mime_type?.startsWith("video/") ? "video" : 
                   fileInfo.mime_type?.startsWith("audio/") ? "audio" :
                   fileInfo.mime_type?.startsWith("image/") ? "image" : "other";

  const streamUrl = `/api/stream/${fileInfo.id}`;

  return (
    <div className="min-h-screen relative flex flex-col items-center p-6 pt-32 md:pt-36 pb-32 overflow-y-auto">
      <div className="scanline" />
      <div className="bg-pulse" />
      <Branding />

      <div className="fixed top-8 right-8 z-50">
        <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-1.5 rounded-full backdrop-blur-md">
          <div className="w-2 h-2 rounded-full bg-neon-green animate-pulse shadow-[0_0_8px_#00ff6a]" />
          <span className="text-[10px] font-bold tracking-[2px] text-neon-green">● LIVE STREAM</span>
        </div>
      </div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[780px] flex flex-col gap-6"
      >
        {/* File Info Card */}
        <div className="glass-liquid p-6 flex flex-col gap-4">
          <h1 className="text-lg md:text-xl font-bold tracking-tight text-white/90 truncate">
            {fileInfo.file_name}
          </h1>
          <div className="flex flex-wrap gap-3">
            <span className="bg-neon-green text-black text-[10px] font-black uppercase tracking-[2px] px-3 py-1 rounded-md">
              {fileType}
            </span>
            <span className="bg-white/5 border border-white/10 text-white/60 text-[10px] font-bold px-3 py-1 rounded-md">
              {fileInfo.mime_type}
            </span>
            <span className="bg-white/5 border border-white/10 text-white/60 text-[10px] font-bold px-3 py-1 rounded-md">
              {fileInfo.file_size >= 1024 * 1024 * 1024 
                ? `${(fileInfo.file_size / (1024 * 1024 * 1024)).toFixed(2)} GB` 
                : `${(fileInfo.file_size / (1024 * 1024)).toFixed(2)} MB`}
            </span>
          </div>
        </div>

        {/* Media Player Card */}
        <div className="glass-liquid p-4">
          <div className="w-full bg-black rounded-xl h-full flex items-center justify-center min-h-[300px] overflow-hidden">
            {fileType === "video" ? (
              <video 
                controls 
                preload="metadata" 
                src={streamUrl}
                crossOrigin="anonymous"
                className="w-full h-auto max-h-[70vh] rounded-xl drop-shadow-md brightness-105 contrast-[1.05]"
                style={{ imageRendering: 'high-quality', filter: 'brightness(1.05) contrast(1.05) saturate(1.1) drop-shadow(0 4px 3px rgba(0,0,0,0.07))' }}
              >
                Your browser does not support the video tag.
              </video>
            ) : fileType === "audio" ? (
              <div className="w-full py-20 px-8 flex flex-col items-center gap-8">
                <Music className="w-24 h-24 text-neon-green animate-pulse" />
                <audio controls className="w-full" src={streamUrl}>
                  Your browser does not support the audio tag.
                </audio>
              </div>
            ) : fileType === "image" ? (
              <img 
                src={streamUrl} 
                alt={fileInfo.file_name} 
                className="max-w-full max-h-[500px] object-contain"
              />
            ) : (
              <div className="py-20 flex flex-col items-center gap-4">
                <HardDrive className="w-20 h-20 text-neon-green" />
                <p className="text-neon-green font-bold tracking-widest text-sm uppercase">Preview not available</p>
              </div>
            )}
          </div>
        </div>

        {/* Push Info Box */}
        <div className="glass-liquid p-6 relative overflow-hidden">
          <div className="flex flex-col gap-3">
            <h3 className="text-neon-green font-black text-[12px] uppercase tracking-[3px] flex items-center gap-2">
              📢 Info
            </h3>
            {!pushInfo || pushInfo === "No announcements at this time." ? (
              <p className="text-sm text-white/40 italic">No announcements at this time.</p>
            ) : (
              <p className="text-sm md:text-base text-white/80 leading-relaxed font-medium whitespace-pre-wrap">
                {pushInfo}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-4">
          <a 
            href={`/download/${fileInfo.id}`}
            className="w-full"
          >
            <button className="w-full bg-neon-green hover:bg-neon-green/90 text-black font-black py-5 rounded-2xl text-[16px] uppercase tracking-[5px] transition-all transform hover:scale-[1.01] hover:shadow-[0_0_30px_rgba(0,255,106,0.4)] flex items-center justify-center gap-3 active:scale-95">
              ⬇️ Download File
            </button>
          </a>

          <a 
            href="https://t.me/filetolink_05bot"
            target="_blank"
            rel="noreferrer"
            className="w-full"
          >
            <button className="w-full glass-liquid hover:bg-neon-green/10 border border-neon-green/30 text-white font-bold py-5 rounded-2xl text-[14px] uppercase tracking-[4px] transition-all flex items-center justify-center gap-3">
              ⚡ Open Bot
            </button>
          </a>
        </div>
      </motion.div>

      <Footer />
    </div>
  );
};

export default function App() {
  const [logs, setLogs] = useState<string[]>([]);
  const [showDebug, setShowDebug] = useState(false);

  useEffect(() => {
    if (!showDebug) return;
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/system-status");
        const data = await res.json();
        setLogs(data.logs || []);
      } catch (e) {}
    };
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, [showDebug]);

  return (
    <BrowserRouter>
      {/* Debug Toggle */}
      <div className="fixed top-4 right-4 z-[60]">
        <button 
          onClick={() => setShowDebug(!showDebug)}
          className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded text-[10px] font-mono text-white/40 border border-white/5 transition-colors"
        >
          {showDebug ? "Hide Debug" : "Show Debug"}
        </button>
      </div>

      {/* Debug Panel */}
      <AnimatePresence>
        {showDebug && (
          <motion.div 
            initial={{ opacity: 0, x: 100 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 100 }}
            className="fixed top-12 right-4 bottom-24 w-80 z-[60] glass rounded-xl p-4 overflow-hidden flex flex-col gap-2"
          >
            <div className="text-[10px] uppercase tracking-widest font-bold text-neon-green/60 border-b border-white/10 pb-2">Bot Console</div>
            <div className="flex-1 overflow-y-auto font-mono text-[10px] space-y-1">
              {logs.map((log, i) => (
                <div key={i} className={log.includes("[ERR]") ? "text-neon-red" : "text-white/60"}>
                  {log}
                </div>
              ))}
              {logs.length === 0 && <div className="text-white/20 italic">No logs yet...</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Routes>
        <Route path="/watch/:id" element={<StreamPage />} />
        <Route path="*" element={
          <div className="min-h-screen relative flex flex-col items-center justify-center p-6 text-center overflow-hidden">
            <div className="scanline" />
            <div className="bg-pulse" />
            <Branding />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="max-w-2xl space-y-12 relative z-10 flex flex-col items-center"
            >
              <div className="flex flex-col items-center gap-0">
                <h1 className="text-6xl md:text-8xl font-black tracking-tighter leading-[0.85] font-brand italic">
                  ULTIMATE<br />
                  <span className="text-neon-green neon-glow-green">BRIDGE</span>
                </h1>
              </div>
              
              <div className="flex flex-col items-center gap-8">
                <p className="text-white/40 font-mono text-xs md:text-sm leading-relaxed max-w-sm uppercase tracking-[3px]">
                  Convert your Telegram media to ultra-fast web streaming links instantly.
                </p>
                
                <div className="flex flex-col md:flex-row items-center gap-6 pt-4">
                  <a 
                    href="https://t.me/filetolink_05bot"
                    target="_blank"
                    rel="noreferrer"
                    className="w-[260px]"
                  >
                    <button className="w-full bg-neon-green hover:bg-neon-green/90 text-black font-black py-4 rounded-2xl text-[14px] uppercase tracking-[4px] transition-all transform hover:scale-[1.02] hover:shadow-[0_0_40px_rgba(0,255,106,0.5)]">
                      Launch Bot ⚡
                    </button>
                  </a>
                </div>
              </div>
            </motion.div>
            <Footer />
          </div>
        } />
      </Routes>
    </BrowserRouter>
  );
}
