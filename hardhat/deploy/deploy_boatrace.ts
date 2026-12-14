import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, execute } = hre.deployments;

  const gold = await deploy("GoldToken", { from: deployer, log: true });
  const race = await deploy("BoatRace", { from: deployer, args: [gold.address], log: true });
  // The game is allowed to mint GOLD (welcome pack + Merchant income).
  await execute("GoldToken", { from: deployer, log: true }, "setMinter", race.address, true);

  console.log(`GoldToken contract: `, gold.address);
  console.log(`BoatRace contract:  `, race.address);
};
export default func;
func.id = "deploy_boatRace_v6_final"; // change this id to force a fresh deployment
func.tags = ["BoatRace"];
