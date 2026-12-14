import { task } from "hardhat/config";

// Publishes the source code of the deployed game on Etherscan, so anyone can read and check what runs onchain.
// Usage: npx hardhat verify-game --network sepolia   (needs: npx hardhat vars set ETHERSCAN_API_KEY)
task("verify-game", "Verifies GoldToken and BoatRace (addresses from deployments/) on Etherscan").setAction(
  async (_args, hre) => {
    const gold = await hre.deployments.get("GoldToken");
    const race = await hre.deployments.get("BoatRace");
    const targets = [
      { name: "GoldToken", address: gold.address, constructorArguments: [] as unknown[] },
      { name: "BoatRace", address: race.address, constructorArguments: [gold.address] as unknown[] },
    ];
    for (const t of targets) {
      console.log(`\nVerifying ${t.name} at ${t.address}…`);
      try {
        await hre.run("verify:verify", { address: t.address, constructorArguments: t.constructorArguments });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/already verified/i.test(msg)) console.log(`${t.name} is already verified.`);
        else throw e;
      }
    }
  },
);
