const http = require('node:http');
const { Contract, JsonRpcProvider, FetchRequest } = require('ethers');
const { address, abi } = require('../contracts/deployments/mainnet/Garden.json');

function route(path) {
    // The deployed renderer exposes exactly these three resources.
    const clean = path.replace(/\/(?:index(?:\.html?)?)?$/, '');
    if (!clean) return [];
    if (clean === '/essay') return ['essay'];
    if (/^\/flower\/[1-9][0-9]{0,19}$/.test(clean)) return clean.slice(1).split('/');
}

function createServer(request, now = Date.now, flowers = {}) {
    const cache = new Map();
    const pending = new Map();
    async function render(resource, key) {
        const [code, body] = await request(resource, []);
        if (Number(code) === 404) return { status: 404 };
        if (Number(code) !== 200) throw Error('Bad renderer response');
        const result = { status: 200, body, time: now() };
        if (cache.size >= 1024) cache.delete(cache.keys().next().value);
        cache.set(key, result);
        return result;
    }
    return http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'no-store');
        const fail = (status, message) => {
            res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(message);
        };
        if (!['GET', 'HEAD'].includes(req.method)) return fail(405, 'Method not allowed');
        const resource = route(req.url.split('?')[0]);
        if (!resource) return fail(404, 'Page not found ⚘');
        const key = resource.join('/');
        const flower = resource[0] === 'flower';
        // Preserve the planter names resolved when these flowers were first viewed.
        if (flower && Object.hasOwn(flowers, resource[1])) {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            res.setHeader('CDN-Cache-Control', 'public, s-maxage=31536000, must-revalidate');
            return res.end(flowers[resource[1]]);
        }
        const ttl = flower ? 31536000 : 12;
        let result = cache.get(key);
        if (!result || now() - result.time >= ttl * 1000) {
            if (!pending.has(key)) {
                if (pending.size >= 12) return fail(503, 'Busy');
                pending.set(key, render(resource, key).finally(() => pending.delete(key)));
            }
            try {
                result = await pending.get(key);
            } catch {
                console.error('Garden render failed', key);
                if (!result || now() - result.time > 300000) return fail(502, 'Renderer unavailable');
                res.setHeader('X-Garden-Cache', 'stale');
            }
        }
        if (result.status === 404) return fail(404, 'Page not found ⚘');
        res.setHeader('Content-Type', flower ? 'application/json' : 'text/html; charset=utf-8');
        if (!res.hasHeader('X-Garden-Cache')) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            res.setHeader('CDN-Cache-Control', 'public, s-maxage=' + ttl + ', must-revalidate');
        }
        res.end(result.body);
    });
}

if (require.main === module) {
    const contracts = ['http://127.0.0.1:8545', 'https://eth.drpc.org', 'https://ethereum-rpc.publicnode.com'].map(url => {
        const rpc = new FetchRequest(url);
        rpc.timeout = 10000;
        const provider = new JsonRpcProvider(rpc, 1, { staticNetwork: true });
        return new Contract(address, abi, provider);
    });
    createServer(async (...args) => {
        for (const contract of contracts) {
            try { return await contract.request(...args); }
            catch { console.error('Garden RPC call failed'); }
        }
        throw Error('No available RPC');
    }, Date.now, require('./flower-snapshot.json')).listen(3333, '127.0.0.1');
}
module.exports = { createServer };
