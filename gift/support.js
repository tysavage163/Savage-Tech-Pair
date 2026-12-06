// Joins the support groups and follows the support channels listed on the proxy site
// (GET <PROXY_URL>/api/v1/links -> { groups: [...], channels: [...] }), same source the bot uses.
// Falls back to FALLBACK_GROUPS if the proxy is unreachable or returns nothing.
const FALLBACK_GROUPS = ['HgfMZUoSbUEDyflPGAfGbp'];

const groupCode = (e) => {
    if (!e) return null;
    const s = String(e).trim();
    const m = s.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i);
    return m ? m[1] : s;
};

const channelRef = (e) => {
    if (!e) return null;
    const s = String(e).trim();
    if (s.endsWith('@newsletter')) return { jid: s, code: null };
    const m = s.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
    return { jid: null, code: m ? m[1] : s };
};

function parseLinks(data) {
    const groups = new Set();
    const channels = new Map();
    if (!data) return { groups: [], channels: [] };

    const gSrc = Array.isArray(data) ? [data] :
        [data.groups, data.groupJids, data.groupInvites, data.groupCodes, data.groupLinks, data.jids];
    for (const src of gSrc) {
        if (!Array.isArray(src)) continue;
        for (const item of src) { const c = groupCode(item); if (c) groups.add(c); }
    }
    if (!Array.isArray(data)) {
        const cSrc = [data.channels, data.chJids, data.channelJids, data.channelCodes, data.channelLinks];
        for (const src of cSrc) {
            if (!Array.isArray(src)) continue;
            for (const item of src) {
                const r = channelRef(item);
                if (!r) continue;
                channels.set(r.jid || 'code:' + r.code, r);
            }
        }
    }
    return { groups: [...groups], channels: [...channels.values()] };
}

async function fetchLinks(proxyUrl) {
    const res = await fetch(proxyUrl.replace(/\/$/, '') + '/api/v1/links', { signal: AbortSignal.timeout(15000) });
    return parseLinks(await res.json());
}

async function joinAndFollow(sock, proxyUrl, tag = 'SUPPORT') {
    let links = { groups: [], channels: [] };
    try { links = await fetchLinks(proxyUrl); }
    catch (e) { console.log(`[${tag}] links fetch failed: ${e.message}`); }
    if (!links.groups.length) links.groups = FALLBACK_GROUPS;

    let joined = 0, followed = 0;

    for (const code of links.groups) {
        try { await sock.groupAcceptInvite(code); joined++; }
        catch (e) {
            if (!/conflict/i.test(e?.message || '')) console.log(`[${tag}] group join skipped: ${e.message}`);
        }
    }

    if (typeof sock.newsletterFollow !== 'function') {
        console.log(`[${tag}] newsletterFollow not available - channel follow skipped`);
        return { joined, followed };
    }
    for (const ref of links.channels) {
        try {
            let jid = ref.jid;
            if (!jid && ref.code && typeof sock.newsletterMetadata === 'function') {
                const meta = await sock.newsletterMetadata('invite', ref.code);
                jid = meta?.id || meta?.jid || null;
            }
            if (jid) { await sock.newsletterFollow(jid); followed++; }
        } catch (e) {
            console.log(`[${tag}] channel follow skipped (${ref.jid || ref.code}): ${e.message}`);
        }
    }
    console.log(`[${tag}] joined ${joined} group(s), followed ${followed} channel(s)`);
    return { joined, followed };
}

module.exports = { joinAndFollow };
