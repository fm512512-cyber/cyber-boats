# Cyber-boats — smart contracts

Solidity contracts of [Cyber-boats](../README.md), built on Zama FHEVM (`@fhevm/solidity`) from the
[FHEVM Hardhat template](https://github.com/zama-ai/fhevm-hardhat-template).

| Contract | Role |
|---|---|
| [`BoatRace.sol`](contracts/BoatRace.sol) | The game: rooms, encrypted boat choices and augmentations, sealed bids, onchain random events, race and stats |
| [`GoldToken.sol`](contracts/GoldToken.sol) | GOLD, the confidential in-game currency (OpenZeppelin ERC-7984); only the game can mint |

## Commands

```bash
npm install
npm run compile
npm test                                              # mock FHEVM tests (test/BoatRace.ts)
npx hardhat deploy --network sepolia --tags BoatRace  # GoldToken → BoatRace(gold) → setMinter(BoatRace)
npm run verify:sepolia                                # verify both contracts on Etherscan
npm run test:sepolia                                  # one real round on Sepolia (uses the deployed contracts)
```

Configuration uses Hardhat variables (`npx hardhat vars set <NAME>`): `MNEMONIC` (deployer), `INFURA_API_KEY`
(Sepolia RPC) and `ETHERSCAN_API_KEY` (contract verification). They are stored outside the repository.

To force a new deployment after changing the contracts, change `func.id` in
[`deploy/deploy_boatrace.ts`](deploy/deploy_boatrace.ts), then update the addresses in `web/src/config.ts`.

## Contract flow

```
Joining ─► BoatPicking ─► BoatReveal ─► Racing ─► Roulette ─┬─► PirateBidding ─► PirateReveal ─┐
 (3 seats)  (encrypted)   (public       (advanceTurns:      ├─► HackBidding ───► HackReveal ───┼─► Racing …
                           decryption)   3 turns)           └─► StormChoice ───► StormReveal ──┘
                                            └──── 2 boats arrived ────► Finished (stats saved)
```

Every `…Reveal` step is closed by a `finalize…(clearValues, proof)` call that anyone can send: the contract checks the
KMS signature (`FHE.checkSignatures`) before applying the result. Every waiting step has a timeout so an absent
player can't block the room.
