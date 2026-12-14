# Cyber-boats — frontend

React 19 + TypeScript + Vite + Tailwind frontend of [Cyber-boats](../README.md), deployed on Vercel
(root directory `web`).

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build
npm run lint     # oxlint
```

- **Contracts**: addresses in [`src/config.ts`](src/config.ts), hand-written ABI in [`src/abi.ts`](src/abi.ts).
- **FHE**: [`src/fhe.ts`](src/fhe.ts) sends every Zama SDK operation (encryption, user/public decryption) to
  [`src/fhe.worker.ts`](src/fhe.worker.ts), so the page never freezes. COOP/COEP headers
  ([`vercel.json`](vercel.json), [`vite.config.ts`](vite.config.ts)) enable the WASM thread pool.
- **Wallet**: [`src/sessionWallet.ts`](src/sessionWallet.ts) creates a wallet in the browser;
  [`api/fund.ts`](api/fund.ts) is a Vercel function that tops it up with Sepolia gas.
- **AI players**: [`src/bots.ts`](src/bots.ts) and [`src/useBots.ts`](src/useBots.ts).

Vercel environment variables: `FUNDER_PRIVATE_KEY` (required for the gas faucet, server-side only), optional
`FUND_TARGET_ETH`, `FUND_MIN_ETH`, `FUND_IP_MAX`, `FUND_DAILY_MAX`, `ALLOWED_ORIGIN`, `SEPOLIA_RPC_URL`,
`KV_REST_API_URL` + `KV_REST_API_TOKEN` (or Upstash) to keep rate limits across instances, and
`VITE_SEPOLIA_RPC_URL` for the frontend RPC.
