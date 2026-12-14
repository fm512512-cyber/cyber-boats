import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { BoatRace, BoatRace__factory, GoldToken } from "../types";
import { expect } from "chai";

const PHASE = {
  Joining: 0,
  BoatPicking: 1,
  BoatReveal: 2,
  Racing: 3,
  PirateBidding: 4,
  Finished: 6,
  Roulette: 7,
  StormChoice: 8,
  StormReveal: 9,
  HackBidding: 10,
  HackReveal: 11,
};
const BIG_SAIL = 0,
  ARMORED = 1,
  MERCHANT = 2,
  CANNON = 3;

describe("BoatRace V6 (GOLD = ERC-7984 token)", function () {
  this.timeout(10 * 60 * 1000);
  let game: BoatRace;
  let token: GoldToken;
  let addr: string;
  let tokenAddr: string;
  let p: HardhatEthersSigner[]; // p[0]=alice p[1]=bob p[2]=carol p[3]=outsider
  let id: bigint;

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    const s = await ethers.getSigners();
    p = s.slice(1, 5);
    token = (await (await ethers.getContractFactory("GoldToken")).deploy()) as unknown as GoldToken;
    tokenAddr = await token.getAddress();
    const factory = (await ethers.getContractFactory("BoatRace")) as BoatRace__factory;
    game = (await factory.deploy(tokenAddr)) as BoatRace;
    addr = await game.getAddress();
    await (await token.setMinter(addr, true)).wait();
    // every player lets the game move their GOLD (one-time approval)
    const until = (await time.latest()) + 10_000_000;
    for (let i = 0; i < 3; i++) await (await token.connect(p[i]).setOperator(addr, until)).wait();
    id = await newRoom();
  });

  async function newRoom(): Promise<bigint> {
    await (await game.connect(p[0]).createRoom()).wait();
    const roomId = await game.roomCount();
    for (let i = 1; i < 3; i++) await (await game.connect(p[i]).joinRoom(roomId)).wait();
    return roomId;
  }

  const room = (roomId = id) => game.getRoom(roomId);
  const phase = async () => Number((await room()).phase);

  async function bal(signer: HardhatEthersSigner) {
    const h = await token.confidentialBalanceOf(signer.address);
    return Number(await fhevm.userDecryptEuint(FhevmType.euint64, h, tokenAddr, signer));
  }

  // boat + augmentations (bit mask: 1 = Gambler 6 GOLD, 2 = Thief 14 GOLD, 4 = Survivor 5 GOLD) in ONE transaction
  async function choose(signer: HardhatEthersSigner, boat: number, augs = 0) {
    const enc = await fhevm.createEncryptedInput(addr, signer.address).add8(boat).add8(augs).encrypt();
    await (await game.connect(signer).chooseBoat(id, enc.handles[0], enc.handles[1], enc.inputProof)).wait();
  }

  async function revealBoats() {
    const h = await game.getEncryptedBoats(id);
    const res = await fhevm.publicDecrypt([h[0], h[1], h[2]]);
    await (await game.finalizeBoats(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function setupRace(boats: number[], augs = [0, 0, 0]) {
    for (let i = 0; i < 3; i++) await choose(p[i], boats[i], augs[i]);
    await revealBoats();
  }

  // ONE transaction plays 3 turns
  const threeTurns = async () => {
    await (await game.advanceTurns(id)).wait();
  };

  async function finalizeRoulette() {
    const h = await game.getEncryptedRoll(id);
    const res = await fhevm.publicDecrypt([h]);
    await (await game.finalizeRoulette(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function bid(signer: HardhatEthersSigner, value: number) {
    const enc = await fhevm.createEncryptedInput(addr, signer.address).add64(value).encrypt();
    await (await game.connect(signer).placeBid(id, enc.handles[0], enc.inputProof)).wait();
  }

  async function pirates(values: number[]) {
    for (let i = 0; i < 3; i++) await bid(p[i], values[i]); // the last bid closes the round by itself
    const loser = await game.getEncryptedLoser(id);
    const res = await fhevm.publicDecrypt([loser]);
    await (await game.finalizePirates(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function finalizeStorm() {
    const h = await game.getEncryptedStorm(id);
    const res = await fhevm.publicDecrypt([h[0], h[1], h[2]]);
    await (await game.finalizeStorm(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function storm(pay: boolean[]) {
    for (let i = 0; i < 3; i++) await (await game.connect(p[i]).stormChoose(id, pay[i])).wait();
    await finalizeStorm();
  }

  async function finalizeHack() {
    const h = await game.getEncryptedRanks(id);
    const res = await fhevm.publicDecrypt([h[0], h[1], h[2]]);
    await (await game.finalizeHackathon(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function hack(values: number[]) {
    for (let i = 0; i < 3; i++) await bid(p[i], values[i]);
    await finalizeHack();
  }

  // The roulette is random: play fresh rooms until the wanted event is drawn (about 2 tries on average).
  async function reachEvent(
    kind: "pirates" | "storm" | "hackathon",
    boats = [MERCHANT, BIG_SAIL, CANNON],
    augs = [0, 0, 0],
  ) {
    for (let tries = 0; tries < 30; tries++) {
      if (tries > 0) {
        await time.increase(700); // the previous room is idle: its players may start a new one
        id = await newRoom();
      }
      await setupRace(boats, augs);
      await threeTurns();
      await finalizeRoulette();
      const ph = await phase();
      if (
        (kind === "pirates" && ph === PHASE.PirateBidding) ||
        (kind === "storm" && ph === PHASE.StormChoice) ||
        (kind === "hackathon" && ph === PHASE.HackBidding)
      )
        return;
    }
    throw new Error(`${kind} never drawn in 30 rooms`);
  }

  it("joining a room tops your GOLD up to 50 (encrypted balance)", async function () {
    expect(await bal(p[0])).to.eq(50);
    expect(await bal(p[2])).to.eq(50);
    const r = await room();
    expect(Number(r.phase)).to.eq(PHASE.BoatPicking);
    await expect(game.connect(p[3]).joinRoom(id)).to.be.revertedWithCustomError(game, "NotJoining");
  });

  it("boat choices are hidden until all 3 are in, then revealed (duplicates allowed)", async function () {
    await choose(p[0], CANNON);
    await choose(p[1], CANNON);
    expect(await phase()).to.eq(PHASE.BoatPicking);
    await choose(p[2], MERCHANT);
    expect(await phase()).to.eq(PHASE.BoatReveal);
    await revealBoats();
    expect((await room()).boatOf.map(Number)).to.deep.eq([CANNON, CANNON, MERCHANT]);
  });

  it("turn 3 starts the roulette, revealing it starts pirates or a storm", async function () {
    await setupRace([MERCHANT, BIG_SAIL, CANNON]);
    await threeTurns();
    const r = await room();
    expect(r.position.map(Number)).to.deep.eq([234, 267, 255]); // meters after 3 turns (the cannon pushes every turn)
    expect(Number(r.phase)).to.eq(PHASE.Roulette);
    await finalizeRoulette();
    expect([PHASE.PirateBidding, PHASE.StormChoice, PHASE.HackBidding]).to.include(await phase());
  });

  it("merchant earns 3 GOLD per turn (9 for the 3 turns of a sequence)", async function () {
    await setupRace([MERCHANT, BIG_SAIL, CANNON]);
    const before = await bal(p[0]);
    await (await game.advanceTurns(id)).wait();
    expect(await bal(p[0])).to.eq(before + 9);
    expect(await bal(p[1])).to.eq(50);
  });

  it("pirates: lowest bidder goes back 90 m, bids are paid in GOLD", async function () {
    await reachEvent("pirates");
    const [a, b, c] = [await bal(p[0]), await bal(p[1]), await bal(p[2])];
    await pirates([10, 30, 5]); // carol bids lowest
    expect((await room()).position.map(Number)).to.deep.eq([234, 267, 165]);
    expect(await phase()).to.eq(PHASE.Racing);
    expect(await bal(p[0])).to.eq(a - 10);
    expect(await bal(p[1])).to.eq(b - 30);
    expect(await bal(p[2])).to.eq(c - 5);
  });

  it("augmentations are bought with the boat, paid in GOLD, and stay secret", async function () {
    await choose(p[0], CANNON, 1 | 2); // Gambler 6 + Thief 14 = 20 GOLD
    await choose(p[1], CANNON, 4); // Survivor 5
    await choose(p[2], MERCHANT, 0); // nothing
    expect(await bal(p[0])).to.eq(30);
    expect(await bal(p[1])).to.eq(45);
    expect(await bal(p[2])).to.eq(50);
    await revealBoats();
    expect((await room()).boatOf.map(Number)).to.deep.eq([CANNON, CANNON, MERCHANT]);
  });

  it("thief: steals 20% of what the two others bid", async function () {
    await reachEvent("pirates", [MERCHANT, BIG_SAIL, CANNON], [2, 0, 0]);
    const [a, b, c] = [await bal(p[0]), await bal(p[1]), await bal(p[2])];
    await pirates([10, 30, 5]); // alice steals (30 + 5) / 5 = 7
    expect(await bal(p[0])).to.eq(a - 10 + 7);
    expect(await bal(p[1])).to.eq(b - 30);
    expect(await bal(p[2])).to.eq(c - 5);
  });

  it("gambler: +5 GOLD when your bid is strictly between the two others", async function () {
    await reachEvent("pirates", [MERCHANT, BIG_SAIL, CANNON], [1, 0, 0]);
    const a = await bal(p[0]);
    await pirates([20, 10, 30]); // 10 < 20 < 30
    expect(await bal(p[0])).to.eq(a - 20 + 5);
  });

  it("gambler: nothing when your bid is the highest", async function () {
    await reachEvent("pirates", [MERCHANT, BIG_SAIL, CANNON], [1, 0, 0]);
    const a = await bal(p[0]);
    await pirates([40, 10, 30]);
    expect(await bal(p[0])).to.eq(a - 40);
  });

  it("survivor: the last boat of the race gets +20% on its pirate bid", async function () {
    await reachEvent("pirates", [MERCHANT, BIG_SAIL, CANNON], [4, 0, 0]); // alice is last (234 m vs 267 and 255)
    // alice 10 (+20% = 12), bob 11, carol 12: without Survivor alice would lose
    await pirates([10, 11, 12]);
    const pos = (await room()).position.map(Number);
    expect(pos[0]).to.eq(234); // alice is safe
    expect(pos[1]).to.eq(177); // bob (11) has the lowest ranked bid: 267 - 90
  });

  it("pirates: a bid you cannot afford counts as 0 (and costs nothing)", async function () {
    await reachEvent("pirates");
    const a = await bal(p[0]);
    await pirates([100000, 10, 20]); // alice bids far more than she owns
    expect(Number((await room()).position[0])).to.eq(144); // 0 bid = lowest: 234 - 90
    expect(await bal(p[0])).to.eq(a);
  });

  it("pirates: armored boat only goes back 35 m", async function () {
    await reachEvent("pirates", [ARMORED, BIG_SAIL, CANNON]);
    const before = Number((await room()).position[0]);
    await pirates([1, 30, 20]); // alice (armored) loses
    expect(Number((await room()).position[0])).to.eq(before - 35); // only 35 m for the Battleship
  });

  it("hackathon: highest +80 m, middle takes the highest bid, lowest -20 m", async function () {
    await reachEvent("hackathon");
    const [a, b, c] = [await bal(p[0]), await bal(p[1]), await bal(p[2])];
    await hack([10, 30, 20]); // bob highest, carol middle, alice lowest
    expect((await room()).position.map(Number)).to.deep.eq([214, 347, 255]); // 234-20, 267+80, 255
    expect(await phase()).to.eq(PHASE.Racing);
    expect(await bal(p[0])).to.eq(a - 10);
    expect(await bal(p[1])).to.eq(b - 30);
    expect(await bal(p[2])).to.eq(c - 20 + 30); // carol pays 20, takes bob's 30
  });

  it("hackathon: an absent bidder counts as 0 and is the lowest", async function () {
    await reachEvent("hackathon");
    await bid(p[0], 10);
    await bid(p[1], 30); // carol never bids
    await expect(game.closeBidding(id)).to.be.revertedWithCustomError(game, "WaitForAllBidsOrTimeout");
    await time.increase(200);
    await (await game.closeBidding(id)).wait();
    await finalizeHack();
    expect((await room()).position.map(Number)).to.deep.eq([234, 347, 235]); // carol 255 - 20, bob 267 + 80
  });

  it("storm: players who pay 15 GOLD stay, the others go back 90 m", async function () {
    await reachEvent("storm");
    const [a, b] = [await bal(p[0]), await bal(p[1])];
    await storm([true, false, false]); // alice pays
    expect((await room()).position.map(Number)).to.deep.eq([234, 177, 165]); // bob 267 - 90, carol 255 - 90
    expect(await phase()).to.eq(PHASE.Racing);
    expect(await bal(p[0])).to.eq(a - 15);
    expect(await bal(p[1])).to.eq(b);
  });

  it("storm: absent players go back after the timeout", async function () {
    await reachEvent("storm");
    await (await game.connect(p[0]).stormChoose(id, true)).wait();
    await expect(game.forceStorm(id)).to.be.revertedWithCustomError(game, "WaitForAllChoicesOrTimeout");
    await time.increase(100);
    await (await game.forceStorm(id)).wait();
    await finalizeStorm();
    expect((await room()).position.map(Number)).to.deep.eq([234, 177, 165]); // bob 267 - 90, carol 255 - 90
  });

  it("full game ends when 2 boats arrive (whatever events are drawn)", async function () {
    await setupRace([MERCHANT, BIG_SAIL, CANNON]);
    let guard = 0;
    while ((await phase()) !== PHASE.Finished && guard++ < 120) {
      await (await game.advanceTurns(id)).wait();
      if ((await phase()) === PHASE.Roulette) {
        await finalizeRoulette();
        const ph = await phase();
        if (ph === PHASE.PirateBidding) await pirates([1, 2, 3]);
        else if (ph === PHASE.HackBidding) await hack([1, 2, 3]);
        else await storm([false, false, false]);
      }
    }
    const r = await room();
    expect(Number(r.phase)).to.eq(PHASE.Finished);
    expect(Number(r.arrivedCount)).to.eq(2);
  });

  it("same-turn arrivals: the boat that was ahead before the turn finishes first", async function () {
    // Play full games until two boats cross the line in the same turn, then check the finish order.
    for (let game_ = 0; game_ < 12; game_++) {
      if (game_ > 0) {
        await time.increase(700);
        id = await newRoom();
      }
      await setupRace([BIG_SAIL, ARMORED, MERCHANT]);
      let before: number[] = [];
      while ((await phase()) !== PHASE.Finished) {
        let last = (await room()).position.map(Number);
        const receipt = await (await game.advanceTurns(id)).wait();
        for (const log of receipt!.logs) {
          const ev = game.interface.parseLog(log);
          if (ev?.name !== "TurnAdvanced") continue;
          before = last; // positions right before this turn
          last = [Number(ev.args.p0), Number(ev.args.p1), Number(ev.args.p2)];
        }
        if ((await phase()) === PHASE.Roulette) {
          await finalizeRoulette();
          const ph = await phase();
          if (ph === PHASE.PirateBidding) await pirates([1, 2, 3]);
          else if (ph === PHASE.HackBidding) await hack([1, 2, 3]);
          else await storm([false, false, false]);
        }
      }
      const r = await room();
      const [first, second] = [Number(r.finishOrder[0]), Number(r.finishOrder[1])];
      if (before[first] < 1000 && before[second] < 1000) {
        // both crossed during the last turn
        expect(before[first]).to.be.gte(before[second]);
        return;
      }
    }
    this.skip(); // no same-turn finish happened (unlikely)
  });

  it("absent picker: forceReveal after the timeout gives Big Sail", async function () {
    await choose(p[0], CANNON);
    await choose(p[1], MERCHANT);
    await expect(game.forceReveal(id)).to.be.revertedWithCustomError(game, "WaitForAllChoicesOrTimeout");
    await time.increase(200); // longer than the countdown + the 150 s picking time
    await (await game.forceReveal(id)).wait();
    await revealBoats();
    expect((await room()).boatOf.map(Number)).to.deep.eq([CANNON, MERCHANT, BIG_SAIL]);
  });

  it("absent pirate bidder: closed after the timeout, absent player loses", async function () {
    await reachEvent("pirates");
    await bid(p[0], 10);
    await bid(p[1], 30); // carol never bids
    await expect(game.closeBidding(id)).to.be.revertedWithCustomError(game, "WaitForAllBidsOrTimeout");
    await time.increase(200);
    await (await game.closeBidding(id)).wait();
    const loser = await game.getEncryptedLoser(id);
    const res = await fhevm.publicDecrypt([loser]);
    await (await game.finalizePirates(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
    expect(Number((await room()).position[2])).to.eq(165); // carol: 255 - 90
  });

  it("a new game resets everybody to the starting amount: leftovers vanish", async function () {
    await reachEvent("pirates");
    await pirates([10, 30, 5]);
    expect(await bal(p[1])).to.eq(20); // bob spent 30
    expect(await bal(p[0])).to.be.greaterThan(40); // alice kept her merchant income
    await time.increase(700); // the old room is idle: players may start a new one
    await newRoom();
    for (let i = 0; i < 3; i++) expect(await bal(p[i])).to.eq(50); // exactly 50, nothing carried over
  });

  it("finishing a game: 1st +2 permanent GOLD, 2nd nothing, 3rd -1 (never below 50 at the start)", async function () {
    await setupRace([MERCHANT, BIG_SAIL, CANNON]);
    let guard = 0;
    while ((await phase()) !== PHASE.Finished && guard++ < 120) {
      await (await game.advanceTurns(id)).wait();
      if ((await phase()) === PHASE.Roulette) {
        await finalizeRoulette();
        const ph = await phase();
        if (ph === PHASE.PirateBidding) await pirates([1, 2, 3]);
        else if (ph === PHASE.HackBidding) await hack([1, 2, 3]);
        else await storm([false, false, false]);
      }
    }
    const r = await room();
    const first = Number(r.finishOrder[0]);
    const second = Number(r.finishOrder[1]);
    const third = 3 - first - second;
    const st = async (i: number) => game.getStats(p[i].address);
    expect(Number((await st(first)).first)).to.eq(1);
    expect(Number((await st(first)).bonus)).to.eq(2);
    expect(Number((await st(second)).second)).to.eq(1);
    expect(Number((await st(second)).bonus)).to.eq(0);
    expect(Number((await st(third)).third)).to.eq(1);
    expect(Number((await st(third)).bonus)).to.eq(0); // 0 - 1 stays at 0
    const start = [50, 50, 50];
    start[first] = 52;
    for (let i = 0; i < 3; i++) expect(Number((await st(i)).startingGold)).to.eq(start[i]);

    await newRoom(); // the finished room does not block anybody
    for (let i = 0; i < 3; i++) expect(await bal(p[i])).to.eq(start[i]); // exactly 50 + bonus
  });

  it("one room at a time: a second room is possible once the first is idle", async function () {
    await expect(game.connect(p[0]).createRoom()).to.be.revertedWithCustomError(game, "AlreadyInAnotherRoom");
    await time.increase(700);
    await (await game.connect(p[0]).createRoom()).wait();
  });

  it("leaveRoom frees your seat while the room is waiting", async function () {
    await (await game.connect(p[3]).createRoom()).wait();
    const rid = await game.roomCount();
    expect(Number((await game.getRoom(rid)).playerCount)).to.eq(1);
    await (await game.connect(p[3]).leaveRoom(rid)).wait();
    expect(Number((await game.getRoom(rid)).playerCount)).to.eq(0);
    await (await game.connect(p[3]).createRoom()).wait(); // free to start another one
    await expect(game.connect(p[0]).leaveRoom(id)).to.be.revertedWithCustomError(game, "GameAlreadyStarted");
  });
});
