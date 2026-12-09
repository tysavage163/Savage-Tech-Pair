// Runs after `npm install`. WhatsApp has been rejecting fresh logins that identify as
// Platform.WEB (error 405 "Connection Failure"). This switches savage-baileys to Platform.MACOS.
// Safe to run many times; never fails the install.
const fs = require('fs');
const path = require('path');

function walk(dir, out = []) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
    for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else if (e.name === 'validate-connection.js') out.push(p);
    }
    return out;
}

function protoHasMacos(root) {
    const stack = [path.join(root, 'WAProto')];
    while (stack.length) {
        const d = stack.pop();
        let entries = [];
        try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { continue; }
        for (const e of entries) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) stack.push(p);
            else if (/\.js$/.test(e.name)) {
                try { if (fs.readFileSync(p, 'utf8').includes('MACOS')) return true; } catch (_) {}
            }
        }
    }
    return false;
}

try {
    const root = path.join(__dirname, '..', 'node_modules', 'savage-baileys');
    if (!fs.existsSync(root)) { console.log('[patch] savage-baileys not installed, skipping'); process.exit(0); }
    if (!protoHasMacos(root)) { console.log('[patch] Platform.MACOS not found in WAProto, skipping'); process.exit(0); }

    const files = walk(path.join(root, 'lib'));
    if (!files.length) { console.log('[patch] validate-connection.js not found, skipping'); process.exit(0); }

    for (const f of files) {
        const src = fs.readFileSync(f, 'utf8');
        if (/\bPlatform\.WEB\b/.test(src)) {
            fs.writeFileSync(f, src.replace(/\bPlatform\.WEB\b/g, 'Platform.MACOS'));
            console.log('[patch] Platform.WEB -> Platform.MACOS in', path.relative(root, f));
        } else {
            console.log('[patch] nothing to change in', path.relative(root, f));
        }
    }
} catch (e) {
    console.log('[patch] skipped:', e.message);
}
process.exit(0);
