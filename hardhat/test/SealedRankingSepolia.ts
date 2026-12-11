import { ethers, fhevm, deployments } from "hardhat";
import { SealedRanking__factory } from "../types";
import { expect } from "chai";

describe("SealedRankingSepolia", function () {
  it("full flow on Sepolia", async function () {
    if (fhevm.isMock) {
      console.warn("This test only runs on Sepolia");
      this.skip();
    }
    this.timeout(10 * 60 * 1000);

    const d = await deployments.get("SealedRanking");
    const [alice, bob, carol] = await ethers.getSigners();
    const contract = SealedRanking__factory.connect(d.address, alice);

    // Fund bob and carol with a little test ETH
    for (const s of [bob, carol]) {
      const tx = await alice.sendTransaction({ to: s.address, value: ethers.parseEther("0.005") });
      await tx.wait();
    }
    console.log("Funded bob and carol");

    const bids: [typeof alice, number][] = [
      [alice, 50],
      [bob, 90],
      [carol, 70],
    ];
    for (const [signer, value] of bids) {
      const enc = await fhevm.createEncryptedInput(d.address, signer.address).add32(value).encrypt();
      const tx = await contract.connect(signer).placeBid(enc.handles[0], enc.inputProof);
      await tx.wait();
      console.log(`Bid placed by ${signer.address}`);
    }

    await (await contract.closeAuction()).wait();
    console.log("Auction closed");

    const [h0, h1, h2] = await contract.getEncryptedRanks();
    const result = await fhevm.publicDecrypt([h0, h1, h2]);
    await (await contract.finalize(result.abiEncodedClearValues, result.decryptionProof)).wait();

    const ranks = [await contract.ranks(0), await contract.ranks(1), await contract.ranks(2)];
    console.log("Ranks (0 = first):", ranks.map(String));
    expect(ranks.map(Number)).to.deep.eq([2, 0, 1]);
  });
});
