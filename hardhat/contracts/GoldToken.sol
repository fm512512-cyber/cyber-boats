// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title GoldToken - the confidential in-game currency of PlunderBound (ERC-7984).
/// @notice Balances and transfers are encrypted. Only the game contract (a "minter") can create new GOLD:
///         a fresh starting amount when a game starts, and the Merchant's income during a race.
contract GoldToken is ZamaEthereumConfig, ERC7984 {
    address public owner;
    mapping(address => bool) public minters;

    constructor() ERC7984("PlunderBound Gold", "GOLD", "") {
        owner = msg.sender;
    }

    function setMinter(address minter, bool allowed) external {
        require(msg.sender == owner, "Not owner");
        minters[minter] = allowed;
    }

    /// Sets the player's balance to EXACTLY `target`: the old balance is burned (without anybody knowing it),
    /// then `target` is minted. GOLD never carries over from one game to the next.
    function resetTo(address to, uint64 target) external {
        require(minters[msg.sender], "Not minter");
        euint64 balance = confidentialBalanceOf(to);
        if (FHE.isInitialized(balance)) _burn(to, balance);
        _mint(to, FHE.asEuint64(target));
    }

    /// Mints a public amount of GOLD (the amount is public, the resulting balance stays encrypted).
    function mintTo(address to, uint64 amount) external {
        require(minters[msg.sender], "Not minter");
        _mint(to, FHE.asEuint64(amount));
    }
}