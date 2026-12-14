<p align="center">
  <img src="docs/banner.svg" alt="Cyber-boats — encrypted regatta on Zama FHEVM" width="100%">
</p>

<h1 align="center">▶ Play Cyber-Boats now</h1>

<p align="center">
  <a href="https://YOUR-VERCEL-URL"><b>https://YOUR-VERCEL-URL</b></a>
</p>

<p align="center">
  <a href="https://YOUR-VERCEL-URL"><img alt="Play now" src="https://img.shields.io/badge/%E2%96%B6%20PLAY%20NOW-2dffa8?style=for-the-badge&labelColor=020809"></a>
  <img alt="Zama FHEVM" src="https://img.shields.io/badge/Zama-FHEVM-2dffa8?style=for-the-badge&labelColor=020809">
  <img alt="Sepolia" src="https://img.shields.io/badge/network-Sepolia-35d8ff?style=for-the-badge&labelColor=020809">
  <img alt="ERC-7984" src="https://img.shields.io/badge/GOLD-ERC--7984-ffc447?style=for-the-badge&labelColor=020809">
  <img alt="Tests" src="https://img.shields.io/badge/tests-24%20passing-2dffa8?style=for-the-badge&labelColor=020809">
</p>

<p align="center">
  <b>Secret bids. Hidden fleet. 3 players, 1 chain, zero peeking.</b><br>
  A 3-player boat race played entirely onchain (Sepolia), where every strategic decision stays encrypted with
  Fully Homomorphic Encryption.<br>Built for the Zama Developer Program — Season 5 (game track).
</p>

---

| | |
|---|---|
| 🎬 **Video (3 min)** | `https://YOUR-VIDEO-LINK` |
| 🐦 **X thread** | `https://YOUR-X-LINK` |
| ⛵ **BoatRace (game)** | [`0x998dD98Fb7971C54Aeca5799aB80E917e9e47d65`](https://sepolia.etherscan.io/address/0x998dD98Fb7971C54Aeca5799aB80E917e9e47d65#code) |
| 🪙 **GoldToken (ERC-7984)** | [`0x3C8a4e9403eA0Dc3a6E4f7dDe4900872AC3E1af1`](https://sepolia.etherscan.io/address/0x3C8a4e9403eA0Dc3a6E4f7dDe4900872AC3E1af1#code) |

This project is not audited, endorsed or operated by Zama. Use at your own risk.

No wallet extension needed: open the page, click **Start playing**, and a session wallet is created and funded with
Sepolia gas for you. Add AI players to start a race alone.

---

## Why this game needs encryption

Cyber-boats is a game of **sealed bids and bluff**. On a transparent chain it simply does not work:

| If this were public… | …the game would break because |
|---|---|
| Event bids (pirates, hackathon) | The last bidder just bids 1 GOLD more than the others, or exactly the cheapest safe amount. |
| Boat choices before the start | Players would wait and counter-pick the others' boats. |
| Secret augmentations | Their whole point is that opponents can't plan around them. |
| GOLD balances | Everyone would know exactly how much each rival can still bid. |

With Zama FHEVM, the contract **computes on encrypted values** (compares bids, ranks them, moves GOLD) and only
reveals the minimum needed to move the race forward: *who* lost the pirate attack — never *how much* anyone bid.

## How a game works

1. **Join a room** (3 seats, humans or AI). Everyone starts with **50 GOLD** + a permanent bonus earned in past races.
2. **Pick a boat in secret** — and optionally buy secret augmentations — in **one encrypted transaction**.
   Boats are revealed together once all 3 have chosen; augmentations are **never** revealed.

   | Boat | Speed | Perk |
   |---|---|---|
   | Neon Sail | 99 m/turn | fastest |
   | Firewall | 94 m/turn | pirates only take 35 m (instead of 90) |
   | Hash Trader | 88 m/turn | +3 GOLD per turn |
   | Pulse Cannon | 85 m/turn | pushes the other boats back 10 m every turn |

   | Secret augmentation | Cost | Effect |
   |---|---|---|
   | Lucky Hash | 6 GOLD | +5 GOLD when your bid is strictly between the two others |
   | Data Thief | 14 GOLD | steal 20% of what the two others bid |
   | Failsafe | 5 GOLD | if you are last in the race, your bid counts +20% |

3. **Race**: one transaction plays 3 turns, replayed on screen. Then the **wheel of events** draws a random event
   onchain:
   - **Cyber-Pirates** — everyone bids GOLD in secret; the lowest bidder goes back 90 m. All bids are lost.
   - **Hackathon** — everyone bids in secret; highest +80 m, middle bid *takes* the highest bid, lowest −20 m.
   - **Ion Storm** — pay 15 GOLD to stay in place, or go back 90 m.
4. **Finish**: the race ends when 2 boats cross the 1000 m line. 1st: +2 permanent GOLD, 3rd: −1 (stats are kept
   onchain per player).

Nobody can block a room: every waiting phase has a timeout after which anyone can move the game on (missing bids
count as 0, missing boat picks get the Neon Sail).

## Confidentiality design

| Data | Type onchain | Who can decrypt | When it becomes public |
|---|---|---|---|
| Boat choice | `euint8` | nobody | all 3 at once, after every player has chosen (public decryption) |
| Augmentations | `euint8` bit mask | nobody, ever | never — only their *effects* are applied, still encrypted |
| Pirate / hackathon bids | `euint64` | nobody | never — only the loser (pirates) or the ranking (hackathon) is revealed |
| GOLD balances | `euint64` (ERC-7984) | **the owner only** (`userDecrypt` + EIP-712 signature) | never |
| Storm: could you afford the toll? | `euint8` | nobody | the outcome only (stayed / went back) |
| Wheel draw | `euint8` (`FHE.randEuint8`) | nobody | after the draw, via verifiable public decryption |

Key techniques (see [`hardhat/contracts/BoatRace.sol`](hardhat/contracts/BoatRace.sol)):

- **Encrypted inputs** — `FHE.fromExternal(input, proof)`: values are encrypted in the browser with a ZK proof of
  knowledge; the node never sees them.
- **Branch-free logic** — bids are compared with `FHE.ge`, the loser and ranks are computed with `FHE.select` /
  `FHE.and`, augmentation payouts are applied with `FHE.select`. No `if` on secret data, so nothing leaks through
  control flow.
- **Unaffordable bids count as 0** — the ERC-7984 `confidentialTransferFrom` transfers 0 when the balance is too
  low, without reverting, so a failed payment can't be observed.
- **ACL** — `FHE.allowThis` to keep ciphertexts in storage, `FHE.allowTransient` to hand a value to the token for
  one call only.
- **Minimal reveals** — `FHE.makePubliclyDecryptable` only on the final result (loser, ranks, boats, draw).
  The clear values come back with a KMS signature, checked onchain by `FHE.checkSignatures` before being applied:
  nobody can submit a fake result.

## GOLD — a confidential ERC-7984 token

[`GoldToken.sol`](hardhat/contracts/GoldToken.sol) extends OpenZeppelin's **ERC-7984** (confidential fungible token).
Balances and transfers are encrypted; only the game contract (a *minter*) can mint the starting amount and the
Hash Trader's income. Every bid and toll is a real confidential transfer from the player to the game
(`setOperator` is approved once, automatically). Your balance is shown at the bottom of the screen and decrypted
**only in your browser**.

## Fairness — verifiable onchain randomness

- The wheel uses **`FHE.randEuint8()`**, generated onchain by the Zama protocol when the 3 turns are played.
  It is encrypted at creation: nobody (players, the room creator or the frontend) knows it in advance.
- It is then publicly decrypted; `finalizeRoulette` verifies the KMS proof (`FHE.checkSignatures`) before applying
  the event and emits `EventDrawn`. The UI links that transaction on Etherscan (**"Random draw verified onchain"**).
- Ties are deterministic and documented in the contract (same-turn arrivals: the boat that was ahead finishes first).
- Contracts are verified on Etherscan, so the deployed code is the code in this repository.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI] -- requests --> W[FHE Web Worker<br/>Zama relayer SDK]
    UI -- signs txs --> SW[Session wallet]
  end
  W -- encrypted inputs + ZK proofs / decryptions --> R[Zama relayer & KMS]
  SW -- transactions --> BR[BoatRace.sol]
  BR -- confidential transfers / mint --> G[GoldToken.sol<br/>ERC-7984]
  BR -. FHE ops .-> C[Zama coprocessors]
  UI -- gas top-up --> F[/Vercel function api/fund/]
  F -- Sepolia ETH --> SW
```

```
cyber-boats/
├── hardhat/                  smart contracts (Zama FHEVM Hardhat template)
│   ├── contracts/            BoatRace.sol (game), GoldToken.sol (ERC-7984)
│   ├── deploy/               hardhat-deploy script (GoldToken → BoatRace → setMinter)
│   ├── tasks/                verify-game (Etherscan), accounts
│   └── test/                 BoatRace.ts (mock FHEVM, 24 tests), BoatRaceSepolia.ts (live network)
└── web/                      frontend (React 19 + Vite + Tailwind), deployed on Vercel
    ├── api/fund.ts           gas faucet: tops up session wallets with Sepolia ETH (rate-limited)
    └── src/
        ├── fhe.ts            FHE client: priority queue (player before AI) + RPC to the worker
        ├── fhe.worker.ts     runs the whole Zama SDK off the main thread (TFHE/KMS WASM, thread pool)
        ├── sessionWallet.ts  in-browser wallet, serialized nonces across tabs
        ├── bots.ts           AI players: their own session wallets, bids based on their decrypted GOLD
        ├── useReplay.ts      replays the 3 turns of a transaction from TurnAdvanced events
        ├── screens/          Lobby, WaitingRoom, Game
        └── components/       BoatPicker, BidEvent, StormEvent, RoulettePanel, RaceBoard, GoldBar, EventLog…
```

### UX choices that make encryption feel effortless

- **No extension, no faucet hunting**: a session wallet lives in the browser and a Vercel function tops it up with
  Sepolia gas. EIP-712 decryption signatures are silent.
- **No frozen page**: all FHE work (proofs, decryptions) runs in a Web Worker with a WASM thread pool
  (COOP/COEP headers), so the board keeps animating while a bid is being encrypted.
- **One transaction per decision**: boat + augmentations in one encrypted input; the last bid closes the round;
  one transaction plays 3 turns.
- **Guided flow**: step headers, timers, an event log, an animated wheel, a turn replay and a final podium.
- **AI players**: fill empty seats and play a full race alone. Bots use the same encrypted flow as humans and bid
  according to their own decrypted balance and race position.

## Run it locally

Requirements: Node.js 20+.

```bash
# contracts
cd hardhat
npm install
npm test                       # 24 tests on the mock FHEVM

# frontend
cd ../web
npm install
npm run dev                    # http://localhost:5173 (uses the Sepolia contracts in src/config.ts)
```

## Deploy your own

```bash
cd hardhat
npx hardhat vars set MNEMONIC            # deployer account (needs Sepolia ETH)
npx hardhat vars set INFURA_API_KEY
npx hardhat vars set ETHERSCAN_API_KEY   # https://etherscan.io/myapikey
npx hardhat deploy --network sepolia --tags BoatRace
npm run verify:sepolia                   # publishes both contracts' source on Etherscan
```

Then put the two printed addresses in `web/src/config.ts`. For the frontend on Vercel (root directory `web`), set:

| Variable | Purpose |
|---|---|
| `FUNDER_PRIVATE_KEY` | key of the wallet that pays gas top-ups (server-side only, never `VITE_`) |
| `FUND_TARGET_ETH`, `FUND_MIN_ETH`, `FUND_IP_MAX`, `FUND_DAILY_MAX` | optional faucet limits |
| `VITE_SEPOLIA_RPC_URL` | optional dedicated RPC endpoint (recommended) |

## Testing

`hardhat/test/BoatRace.ts` covers the whole game on the mock FHEVM: encrypted GOLD top-up, hidden boat choices,
roulette, pirates, hackathon, storm, all three augmentations, unaffordable bids, timeouts for absent players,
same-turn finishes, permanent stats and room lifecycle. `BoatRaceSepolia.ts` plays a real round on Sepolia
(`npm run test:sepolia`).

## Disclaimer

Testnet project, not audited, not endorsed or operated by Zama. The session wallet is meant for Sepolia ETH and
in-game GOLD only.

## License

BSD-3-Clause-Clear (see [`hardhat/LICENSE`](hardhat/LICENSE)).
