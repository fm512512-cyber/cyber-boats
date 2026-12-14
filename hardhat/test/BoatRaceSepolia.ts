import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { BoatRace__factory, GoldToken__factory } from "../types";
import { expect } from "chai";

const BIG_SAIL = 0,
  MERCHANT = 2,
  CANNON = 3;

describe("BoatRaceSepolia", function () {
  it("3 players: encrypted boat choice + 3 turns + roulette + event on Sepolia", async function () {
    if (fhevm.isMock) {
      console.warn("This test only runs on Sepolia");
      this.skip();
    }
    this.timeout(30 * 60 * 1000);

    const d = await deployments.get("BoatRace");
    const dg = await deployments.get("GoldToken");
    const all = await ethers.getSigners();
    const p: HardhatEthersSigner[] = all.slice(0, 3); // alice, bob, carol
    const game = BoatRace__factory.connect(d.address, p[0]);
    const gold = GoldToken__factory.connect(dg.address, p[0]);

    let spent = 0n;
    console.log("Main wallet balance:", ethers.formatEther(await ethers.provider.getBalance(p[0].address)), "ETH");

    async function send(txPromise: Promise<any>) {
      const rc = await (await txPromise).wait();
      spent += rc.fee;
      return rc;
    }
    async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
      const t = Date.now();
      const r = await fn();
      console.log(`   ⏱ ${label}: ${((Date.now() - t) / 1000).toFixed(1)} s`);
      return r;
    }

    for (const s of p.slice(1)) {
      await send(p[0].sendTransaction({ to: s.address, value: ethers.parseEther("0.005") }));
    }

    // one-time approval: the game may move each player's GOLD
    const until = Math.floor(Date.now() / 1000) + 86400;
    await timed("3 setOperator", async () => {
      for (const s of p) await send(gold.connect(s).setOperator(d.address, until));
    });

    let id = 0n;
    await timed("createRoom + 2 joinRoom (mints 50 GOLD each)", async () => {
      await send(game.connect(p[0]).createRoom());
      id = await game.roomCount();
      for (const s of p.slice(1)) await send(game.connect(s).joinRoom(id));
    });
    console.log("Room id:", id.toString());

    console.log("BOAT CHOICE");
    const boats = [MERCHANT, BIG_SAIL, CANNON]; // alice, bob, carol
    await timed("3 encrypted boat choices", async () => {
      for (let i = 0; i < 3; i++) {
        const aug = i === 0 ? 2 : 0; // alice buys the Thief (14 GOLD), in the same transaction as her boat
        const enc = await fhevm.createEncryptedInput(d.address, p[i].address).add8(boats[i]).add8(aug).encrypt();
        await send(game.connect(p[i]).chooseBoat(id, enc.handles[0], enc.handles[1], enc.inputProof));
      }
    });
    const hb = await game.getEncryptedBoats(id);
    const res0 = await timed("public decryption (KMS)", () => fhevm.publicDecrypt([hb[0], hb[1], hb[2]]));
    await timed("finalizeBoats (proof check)", () =>
      send(game.finalizeBoats(id, res0.abiEncodedClearValues, res0.decryptionProof)),
    );
    console.log("Boats:", (await game.getRoom(id)).boatOf.map(Number));

    await timed("advanceTurns (1 transaction = 3 turns)", () => send(game.advanceTurns(id)));
    console.log("Positions after 3 turns:", (await game.getRoom(id)).position.map(Number));

    console.log("ROULETTE");
    const hr = await game.getEncryptedRoll(id);
    const resR = await timed("public decryption of the random draw (KMS)", () => fhevm.publicDecrypt([hr]));
    await timed("finalizeRoulette (proof check)", () =>
      send(game.finalizeRoulette(id, resR.abiEncodedClearValues, resR.decryptionProof)),
    );
    const eventPhase = Number((await game.getRoom(id)).phase);
    async function bid(signer: HardhatEthersSigner, value: number) {
      const enc = await fhevm.createEncryptedInput(d.address, signer.address).add64(value).encrypt();
      await send(game.connect(signer).placeBid(id, enc.handles[0], enc.inputProof));
    }
    if (eventPhase === 4) {
      console.log("EVENT DRAWN: PIRATES");
      for (let i = 0; i < 3; i++) await bid(p[i], [10, 50, 5][i]);
      const loser = await game.getEncryptedLoser(id);
      const res2 = await timed("public decryption (KMS)", () => fhevm.publicDecrypt([loser]));
      await send(game.finalizePirates(id, res2.abiEncodedClearValues, res2.decryptionProof));
      expect((await game.getRoom(id)).position[2]).to.eq(165n); // carol bid lowest -> back 90 m (255 - 90)
    } else if (eventPhase === 10) {
      console.log("EVENT DRAWN: HACKATHON");
      for (let i = 0; i < 3; i++) await bid(p[i], [10, 50, 5][i]);
      const hr2 = await game.getEncryptedRanks(id);
      const res4 = await timed("public decryption (KMS)", () => fhevm.publicDecrypt([hr2[0], hr2[1], hr2[2]]));
      await send(game.finalizeHackathon(id, res4.abiEncodedClearValues, res4.decryptionProof));
      // bob highest +80, alice middle (takes bob's 50), carol lowest -20
      expect((await game.getRoom(id)).position.map(Number)).to.deep.eq([234, 347, 235]);
    } else {
      console.log("EVENT DRAWN: STORM");
      for (let i = 0; i < 3; i++) await send(game.connect(p[i]).stormChoose(id, i === 0));
      const hs = await game.getEncryptedStorm(id);
      const res3 = await timed("public decryption (KMS)", () => fhevm.publicDecrypt([hs[0], hs[1], hs[2]]));
      await send(game.finalizeStorm(id, res3.abiEncodedClearValues, res3.decryptionProof));
      expect((await game.getRoom(id)).position.map(Number)).to.deep.eq([234, 177, 165]); // alice paid, bob 267 - 90, carol 255 - 90
    }
    console.log("Positions after the event:", (await game.getRoom(id)).position.map(Number));
    expect(Number((await game.getRoom(id)).phase)).to.eq(3); // back to the race
    console.log("Gas cost paid (all players):", ethers.formatEther(spent), "ETH");
  });
});
