// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint32, ebool, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Mini-test: 3 sealed bids, only the ranking is revealed.
contract SealedRanking is ZamaEthereumConfig {
    address[3] public bidders;
    euint32[3] private _bids;
    uint8 public bidCount;
    bool public closed;
    bool public finalized;

    euint8[3] private _encRanks;
    uint8[3] public ranks; // 0 = first place

    function placeBid(externalEuint32 input, bytes calldata proof) external {
        require(!closed, "Auction closed");
        require(bidCount < 3, "Already 3 bids");
        for (uint8 i = 0; i < bidCount; i++) {
            require(bidders[i] != msg.sender, "Already bid");
        }
        euint32 bid = FHE.fromExternal(input, proof);
        FHE.allowThis(bid);
        bidders[bidCount] = msg.sender;
        _bids[bidCount] = bid;
        bidCount++;
    }

    /// Compares the bids while encrypted, then allows the ranks to be decrypted publicly.
    function closeAuction() external {
        require(bidCount == 3, "Need 3 bids");
        require(!closed, "Already closed");
        closed = true;

        // On ties, the earlier bidder wins (ge = greater or equal).
        ebool c01 = FHE.ge(_bids[0], _bids[1]);
        ebool c02 = FHE.ge(_bids[0], _bids[2]);
        ebool c12 = FHE.ge(_bids[1], _bids[2]);

        euint8 one = FHE.asEuint8(1);
        euint8 zero = FHE.asEuint8(0);

        // rank = number of players who beat me
        euint8 r0 = FHE.add(FHE.select(c01, zero, one), FHE.select(c02, zero, one));
        euint8 r1 = FHE.add(FHE.select(c01, one, zero), FHE.select(c12, zero, one));
        euint8 r2 = FHE.add(FHE.select(c02, one, zero), FHE.select(c12, one, zero));

        _encRanks[0] = r0;
        _encRanks[1] = r1;
        _encRanks[2] = r2;
        for (uint8 i = 0; i < 3; i++) {
            FHE.allowThis(_encRanks[i]);
            FHE.makePubliclyDecryptable(_encRanks[i]);
        }
    }

    function getEncryptedRanks() external view returns (euint8, euint8, euint8) {
        return (_encRanks[0], _encRanks[1], _encRanks[2]);
    }

    /// Anyone can submit the decrypted ranks with the proof; the contract verifies it.
    function finalize(bytes calldata abiEncodedClearValues, bytes calldata decryptionProof) external {
        require(closed, "Not closed");
        require(!finalized, "Already finalized");

        bytes32[] memory handles = new bytes32[](3);
        handles[0] = FHE.toBytes32(_encRanks[0]);
        handles[1] = FHE.toBytes32(_encRanks[1]);
        handles[2] = FHE.toBytes32(_encRanks[2]);

        FHE.checkSignatures(handles, abiEncodedClearValues, decryptionProof);

        (uint8 a, uint8 b, uint8 c) = abi.decode(abiEncodedClearValues, (uint8, uint8, uint8));
        ranks[0] = a;
        ranks[1] = b;
        ranks[2] = c;
        finalized = true;
    }
}
