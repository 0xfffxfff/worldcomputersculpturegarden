# Garden mainnet service

The production entry point is `mainnet.js`. The existing `index.js` is for local contract development. The service uses the mainnet deployment artifact, the local Ethereum node and two public fallback providers. It listens on 127.0.0.1 port 3333. A shared cache refreshes the artwork and essay after 12 seconds. The first 301 flowers retain their original public JSON responses from the previous host in `flower-snapshot.json`. Later flower metadata is kept in memory for up to one year, so a restart can pick up ENS name changes. Only successful responses enter the cache.

Run `npm ci --ignore-scripts` and `node --test mainnet.test.js` here. To deploy from this directory to the RPC machine with the existing directories:

```sh
host=ubuntu@54.36.106.130
rsync -az mainnet.js flower-snapshot.json garden.service package*.json "$host:/data/garden/server/"
rsync -az ../contracts/deployments/mainnet/Garden.json "$host:/data/garden/contracts/deployments/mainnet/"
ssh "$host" 'cd /data/garden/server &&
  npm ci --omit=dev --ignore-scripts --cache "$PWD/.npm" &&
  sudo install -m644 garden.service /etc/systemd/system/garden.service &&
  sudo systemctl daemon-reload &&
  sudo systemctl enable garden &&
  sudo systemctl restart garden &&
  curl --retry 4 --retry-connrefused -fsS http://127.0.0.1:3333/flower/1'
```

Caddy routes are maintained in the RPC repository. Compare the homepage at the same block height when checking against another host, since the block changes the artwork.
