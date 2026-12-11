import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { SealedRanking, SealedRanking__factory } from "../types";
import { expect } from "chai";

describe("SealedRanking", function () {
  let contract: SealedRanking;
  let address: string;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let carol: HardhatEthersSigner;

  before(async function () {
    const s = await ethers.getSigners();
    alice = s[1];
    bob = s[2];
    carol = s[3];
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      this.skip();
    }
    const factory = (await ethers.getContractFactory("SealedRanking")) as SealedRanking__factory;
    contract = (await factory.deploy()) as SealedRanking;
    address = await contract.getAddress();
  });

  async function bid(signer: HardhatEthersSigner, value: number) {
    const enc = await fhevm.createEncryptedInput(address, signer.address).add32(value).encrypt();
    const tx = await contract.connect(signer).placeBid(enc.handles[0], enc.inputProof);
    await tx.wait();
  }

  async function closeAndFinalize() {
    await (await contract.closeAuction()).wait();
    const [h0, h1, h2] = await contract.getEncryptedRanks();
    const result = await fhevm.publicDecrypt([h0, h1, h2]);
    await (await contract.finalize(result.abiEncodedClearValues, result.decryptionProof)).wait();
  }

  it("ranks three secret bids", async function () {
    await bid(alice, 50);
    await bid(bob, 90);
    await bid(carol, 70);
    await closeAndFinalize();

    expect(await contract.ranks(0)).to.eq(2); // alice: 3rd
    expect(await contract.ranks(1)).to.eq(0); // bob: 1st
    expect(await contract.ranks(2)).to.eq(1); // carol: 2nd
  });

  it("earlier bidder wins ties", async function () {
    await bid(alice, 60);
    await bid(bob, 60);
    await bid(carol, 10);
    await closeAndFinalize();

    expect(await contract.ranks(0)).to.eq(0);
    expect(await contract.ranks(1)).to.eq(1);
    expect(await contract.ranks(2)).to.eq(2);
  });
});
