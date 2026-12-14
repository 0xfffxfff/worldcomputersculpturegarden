const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./mainnet');

async function start(t, request, clock, flowers) {
    const server = createServer(request, clock, flowers);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    return path => fetch('http://127.0.0.1:' + server.address().port + path);
}

test('maps aliases to the deployed renderer and avoids RPC for invalid paths', async t => {
    const calls = [];
    const get = await start(t, async resource => {
        calls.push(resource);
        return [200n, resource.join('/')];
    });
    for (const path of ['/', '/index.html', '/index?x=1', '/essay/', '/essay/index.htm', '/flower/1']) {
        const response = await get(path);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('access-control-allow-origin'), '*');
        if (path === '/flower/1') assert.equal(response.headers.get('content-type'), 'application/json');
    }
    for (const path of ['/bad', '/flower/0', '/flower/abc', '/essay//', '/flower/1/2']) {
        assert.equal((await get(path)).status, 404);
    }
    assert.deepEqual(calls, [[], ['essay'], ['flower', '1']]);
});

test('shares in-flight renders, refreshes after 12s and bounds stale responses', async t => {
    let now = 0, calls = 0;
    const get = await start(t, async () => {
        calls++;
        await new Promise(resolve => setTimeout(resolve, 20));
        if (now > 12000) throw Error('offline');
        return [200n, String(now)];
    }, () => now);
    await Promise.all([get('/'), get('/'), get('/')]);
    assert.equal(calls, 1);
    now = 12000;
    assert.equal(await (await get('/')).text(), '12000');
    now = 24000;
    assert.equal((await get('/')).headers.get('x-garden-cache'), 'stale');
    now = 320000;
    assert.equal((await get('/')).status, 502);
});

test('a missing flower can appear later', async t => {
    let count = 0;
    const get = await start(t, async () => ++count === 1 ? [404n, ''] : [200n, '{}']);
    assert.equal((await get('/flower/4')).status, 404);
    assert.equal((await get('/flower/4')).status, 200);
});

test('preserves archived flower responses and renders new ones live', async t => {
    const get = await start(t, async () => [200n, 'live'], Date.now, { 1: 'saved' });
    assert.equal(await (await get('/flower/1')).text(), 'saved');
    assert.equal(await (await get('/flower/2')).text(), 'live');
});
