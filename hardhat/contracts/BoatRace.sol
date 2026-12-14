// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint64, ebool, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Minimal view of the GOLD token (ERC-7984, OpenZeppelin) used by the game.
interface IGoldToken {
    function mintTo(address to, uint64 amount) external;

    function resetTo(address to, uint64 target) external;

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);

    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
}

/// @title BoatRace V6 - 3-player multi-room race on Zama FHEVM.
/// @notice Boat choices are encrypted and revealed together; event bids and GOLD balances stay encrypted (FHE).
///         Absent players cannot block a room: every waiting phase has a timeout anyone can trigger.
contract BoatRace is ZamaEthereumConfig {
    // ------------------------------------------------------------------ errors
    error AlreadyBid();
    error AlreadyChose();
    error AlreadyInAnotherRoom();
    error AlreadyJoined();
    error GameAlreadyStarted();
    error NoBiddingNow();
    error NoRouletteNow();
    error NoStormNow();
    error NoSuchRoom();
    error NotAPlayer();
    error NotInBoatReveal();
    error NotInHackathonReveal();
    error NotInPirateReveal();
    error NotInStormReveal();
    error NotJoining();
    error NotPicking();
    error NotRacing();
    error WaitForAllBidsOrTimeout();
    error WaitForAllChoicesOrTimeout();

    // ------------------------------------------------------------------ game rules
    enum Phase {
        Joining,
        BoatPicking, // everybody picks a boat at the same time, choices are encrypted
        BoatReveal, // all choices are in: public decryption, then the race starts
        Racing,
        PirateBidding,
        PirateReveal,
        Finished,
        Roulette, // a random event was drawn onchain, waiting for its public reveal
        StormChoice, // everybody decides: go back 100 m or pay to stay
        StormReveal,
        HackBidding, // Hackathon: everybody bids in secret
        HackReveal // all bids are in: public decryption of the ranking
    }

    uint8 public constant PLAYERS = 3;
    uint16 public constant TRACK_LENGTH = 1000; // meters
    uint8 public constant MAX_ARRIVALS = 2; // the race ends when 2 boats have arrived
    uint16 public constant PIRATE_DAMAGE = 90; // meters lost by the lowest pirate bidder
    uint16 public constant PIRATE_DAMAGE_ARMORED = 35; // ... only 35 m for the Battleship
    // Boat speeds, in meters per turn
    uint16 public constant SPEED_BIG_SAIL = 99;
    uint16 public constant SPEED_ARMORED = 94;
    uint16 public constant SPEED_MERCHANT = 88; // + MERCHANT_INCOME GOLD per turn
    uint16 public constant SPEED_CANNON = 85;
    uint16 public constant CANNON_PUSH = 10; // meters: every turn each Cannon pushes the other boats back
    uint8 public constant EVENT_COUNT = 3; // 0 = pirates, 1 = storm, 2 = hackathon
    uint16 public constant HACK_BOOST = 80; // meters won by the highest bidder
    uint16 public constant HACK_PENALTY = 20; // meters lost by the lowest bidder
    uint16 public constant STORM_DAMAGE = 90; // meters
    uint64 public constant STORM_COST = 15; // GOLD
    uint32 public constant STORM_TIMEOUT = 45;
    uint32 public constant ROULETTE_WAIT = 18; // seconds: the front-end replays the 3 turns (~12 s), then the wheel waits a few seconds
    uint64 public constant START_GOLD = 50; // every game starts with 50 GOLD + the permanent bonus
    uint32 public constant MAX_BONUS = 100; // cap of the permanent bonus
    uint32 public constant STALE_AFTER = 600; // seconds: an idle room no longer blocks its players

    // Secret augmentations, bought together with the boat (bit mask, kept encrypted all game long).
    uint8 public constant AUG_GAMBLER = 1; // pirate bid between the two others: +5 GOLD
    uint8 public constant AUG_THIEF = 2; // pirate bids: steal 20% of what the two others bid together
    uint8 public constant AUG_SURVIVOR = 4; // last in the race: your pirate bid counts +20%
    uint8 public constant AUG_ALL = 7;
    uint64 public constant COST_GAMBLER = 6;
    uint64 public constant COST_THIEF = 14;
    uint64 public constant COST_SURVIVOR = 5;
    uint64 public constant GAMBLER_REWARD = 5;
    uint64 public constant MERCHANT_INCOME = 3; // GOLD minted per turn to a Merchant
    uint32 public constant COUNTDOWN = 10; // seconds between "room full" and "pick your boat"
    uint32 public constant PICK_TIMEOUT = 150; // seconds to pick, counted after the countdown
    uint32 public constant BID_TIMEOUT = 150; // seconds, pirate bids
    uint8 public constant BIG_SAIL = 0;
    uint8 public constant ARMORED = 1;
    uint8 public constant MERCHANT = 2;
    uint8 public constant CANNON = 3;

    /// Public state of a room.
    struct Room {
        Phase phase;
        uint8 playerCount;
        uint8 roundCount; // pirate bids received this round
        uint8 bidMask; // bit i set = seat i has already bid this round
        uint8 pickMask; // bit i set = seat i has locked its (encrypted) boat choice
        uint8 arrivedCount;
        uint8 turn;
        uint64 deadline; // 0 = no deadline in this phase
        uint64 startAt; // end of the countdown
        uint64 updatedAt; // last activity (used to release players of abandoned rooms)
        address[3] players;
        uint8[3] roundBidder; // seat that sent the bid in each slot
        uint8[3] boatOf; // valid once the boats are revealed
        uint16[3] position; // meters
        bool[3] arrived;
        uint8[3] finishOrder;
    }

    /// Encrypted state of a room.
    struct Secrets {
        euint64[3] roundBids; // GOLD really paid, indexed by slot (order bids were sent)
        euint64[3] effBids; // bids used for the ranking (after the Survivor bonus)
        euint8[3] augs; // bought augmentations per seat (secret, never revealed)
        euint8[3] boatChoices; // indexed by seat
        euint8 encLoser;
        euint8 eventRoll; // random number drawn onchain for the roulette
        euint8[3] encRanks; // Hackathon: rank of each bid slot (0 = highest)
        // >= 10 means "paid the toll". Each seat gets a DIFFERENT value on purpose: two identical encrypted
        // values would share the same handle and break the batch public decryption.
        euint8[3] stormCode;
    }

    event RoomCreated(uint256 indexed roomId, address creator);
    event PlayerJoined(uint256 indexed roomId, address player, uint8 seat);
    event PhaseChanged(uint256 indexed roomId, Phase phase);
    // Positions after each turn: the front-end replays the 3 turns of a sequence one by one.
    event TurnAdvanced(uint256 indexed roomId, uint8 turn, uint16 p0, uint16 p1, uint16 p2);
    event PirateAttack(uint256 indexed roomId, uint8 seat);
    event EventDrawn(uint256 indexed roomId, uint8 eventId);
    event HackathonResult(uint256 indexed roomId, uint8 winnerSeat, uint8 middleSeat, uint8 loserSeat);

    IGoldToken public immutable gold; // confidential GOLD token (ERC-7984)

    /// Public career record (places are public anyway). It decides the starting GOLD of the next games.
    struct Stats {
        uint32 first;
        uint32 second;
        uint32 third;
        uint32 bonus; // permanent bonus: +2 per 1st place, -1 per 3rd place, never below 0
    }
    mapping(address => Stats) private _stats;
    mapping(address => uint256) private _activeRoom; // a wallet plays one room at a time
    uint256 public roomCount;
    mapping(uint256 => Room) private _rooms;
    mapping(uint256 => Secrets) private _secrets;
    mapping(uint256 => mapping(address => uint8)) private _seatPlusOne;

    constructor(IGoldToken goldToken) {
        gold = goldToken;
    }

    // ---------------------------------------------------------------- Rooms
    function createRoom() external returns (uint256 id) {
        id = ++roomCount;
        emit RoomCreated(id, msg.sender);
        _join(id, msg.sender);
    }

    function joinRoom(uint256 id) external {
        _join(id, msg.sender);
    }

    /// Leave a room that is still waiting for players (frees your seat and lets you join another room).
    function leaveRoom(uint256 id) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.Joining)) revert GameAlreadyStarted();
        uint8 sp = _seatPlusOne[id][msg.sender];
        if (!(sp != 0)) revert NotAPlayer();
        uint8 seat = sp - 1;
        uint8 last = r.playerCount - 1;
        if (seat != last) {
            address moved = r.players[last];
            r.players[seat] = moved;
            _seatPlusOne[id][moved] = seat + 1;
        }
        r.players[last] = address(0);
        _seatPlusOne[id][msg.sender] = 0;
        r.playerCount--;
        r.updatedAt = uint64(block.timestamp);
        if (_activeRoom[msg.sender] == id) _activeRoom[msg.sender] = 0;
    }

    function _join(uint256 id, address who) private {
        Room storage r = _room(id);
        if (!(r.phase == Phase.Joining)) revert NotJoining();
        if (!(_seatPlusOne[id][who] == 0)) revert AlreadyJoined();
        uint256 active = _activeRoom[who];
        if (active != 0) {
            Room storage old = _rooms[active];
            if (!(old.phase == Phase.Finished || block.timestamp > old.updatedAt + STALE_AFTER)) {
                revert AlreadyInAnotherRoom();
            }
        }
        _activeRoom[who] = id;
        r.updatedAt = uint64(block.timestamp);
        uint8 seat = r.playerCount;
        r.players[seat] = who;
        _seatPlusOne[id][who] = seat + 1;
        r.playerCount++;
        emit PlayerJoined(id, who, seat);
        if (r.playerCount == PLAYERS) {
            // everybody starts with exactly 50 GOLD + their permanent bonus (old GOLD is burned)
            for (uint8 i = 0; i < PLAYERS; i++) gold.resetTo(r.players[i], startGold(r.players[i]));
            _resetRound(r);
            r.startAt = uint64(block.timestamp + COUNTDOWN);
            _setPhase(id, r, Phase.BoatPicking, COUNTDOWN + PICK_TIMEOUT);
        }
    }

    // ---------------------------------------------------------------- Boat choice (encrypted, simultaneous)
    /// Free choice, several players may take the same boat. Nobody sees the others' choices until all are in.
    /// One transaction: encrypted boat + encrypted augmentations (paid in GOLD, all or nothing).
    function chooseBoat(uint256 id, externalEuint8 input, externalEuint8 augInput, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.BoatPicking)) revert NotPicking();
        uint8 sp = _seatPlusOne[id][msg.sender];
        if (!(sp != 0)) revert NotAPlayer();
        uint8 seat = sp - 1;
        if (!((r.pickMask & (uint8(1) << seat)) == 0)) revert AlreadyChose();
        r.pickMask |= uint8(1) << seat;

        euint8 v = FHE.fromExternal(input, proof);
        v = FHE.select(FHE.lt(v, 4), v, FHE.asEuint8(BIG_SAIL)); // invalid boat -> Big Sail
        FHE.allowThis(v);
        _secrets[id].boatChoices[seat] = v;
        _buyAugments(id, seat, augInput, proof);

        if (r.pickMask == uint8((1 << PLAYERS) - 1)) _startReveal(id, r);
    }

    /// Anyone can call it after the deadline: missing choices become Big Sail.
    function forceReveal(uint256 id) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.BoatPicking)) revert NotPicking();
        if (!(block.timestamp > r.deadline)) revert WaitForAllChoicesOrTimeout();
        for (uint8 seat = 0; seat < PLAYERS; seat++) {
            if ((r.pickMask & (uint8(1) << seat)) != 0) continue;
            _secrets[id].boatChoices[seat] = FHE.asEuint8(uint8(BIG_SAIL + 4 * seat)); // unique per seat, see finalizeBoats
            _secrets[id].augs[seat] = FHE.asEuint8(0);
            FHE.allowThis(_secrets[id].augs[seat]);
            FHE.allowThis(_secrets[id].boatChoices[seat]);
            r.pickMask |= uint8(1) << seat;
        }
        _startReveal(id, r);
    }

    function _startReveal(uint256 id, Room storage r) private {
        for (uint8 i = 0; i < PLAYERS; i++) {
            FHE.makePubliclyDecryptable(_secrets[id].boatChoices[i]);
        }
        _setPhase(id, r, Phase.BoatReveal, 0);
    }

    function finalizeBoats(uint256 id, bytes calldata clearValues, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.BoatReveal)) revert NotInBoatReveal();
        bytes32[] memory h = new bytes32[](3);
        for (uint8 i = 0; i < 3; i++) {
            h[i] = FHE.toBytes32(_secrets[id].boatChoices[i]);
        }
        FHE.checkSignatures(h, clearValues, proof);
        uint8[3] memory boats = abi.decode(clearValues, (uint8[3]));
        for (uint8 seat = 0; seat < 3; seat++) {
            r.boatOf[seat] = boats[seat] % 4; // % 4 removes the per-seat offset of absent players
        }
        _setPhase(id, r, Phase.Racing, 0);
    }

    // ---------------------------------------------------------------- Pirate bids
    function placeBid(uint256 id, externalEuint64 input, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.PirateBidding || r.phase == Phase.HackBidding)) revert NoBiddingNow();
        uint8 sp = _seatPlusOne[id][msg.sender];
        if (!(sp != 0)) revert NotAPlayer();
        uint8 seat = sp - 1;
        if (!((r.bidMask & (uint8(1) << seat)) == 0)) revert AlreadyBid();
        r.bidMask |= uint8(1) << seat;

        Secrets storage s = _secrets[id];
        euint64 bid = FHE.fromExternal(input, proof);
        FHE.allowTransient(bid, address(gold));
        // The token moves the bid from the player to this contract (the player approved this contract as operator).
        // If the player cannot afford it, the token transfers 0 and the bid counts as 0.
        euint64 paid = gold.confidentialTransferFrom(msg.sender, address(this), bid);
        FHE.allowThis(paid);

        s.roundBids[r.roundCount] = paid;
        r.roundBidder[r.roundCount] = seat;
        r.roundCount++;
        // The last bid closes the round in the same transaction: one transaction less for everybody.
        if (r.roundCount == PLAYERS) _closeBids(id, r);
    }

    /// Only needed when somebody did not bid: anyone can close after the deadline (missing bids count as 0).
    /// When all 3 bids are in, the last placeBid already closed the round.
    function closeBidding(uint256 id) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.PirateBidding || r.phase == Phase.HackBidding)) revert NoBiddingNow();
        if (!(block.timestamp > r.deadline)) revert WaitForAllBidsOrTimeout();
        _fillMissingBids(r, _secrets[id]);
        _closeBids(id, r);
    }

    // Survivor bonus, then pirates: find the lowest bidder / hackathon: rank the 3 bids. Both are revealed afterwards.
    function _closeBids(uint256 id, Room storage r) private {
        Secrets storage s = _secrets[id];
        _applySurvivor(r, s);
        ebool[3] memory c = _compare(s);
        if (r.phase == Phase.PirateBidding) {
            _computeLoser(s, c);
            _setPhase(id, r, Phase.PirateReveal, 0);
        } else {
            _computeRanks(s, c);
            _setPhase(id, r, Phase.HackReveal, 0);
        }
    }

    // Absent players bid 0 and are placed last: they lose every tie.
    function _fillMissingBids(Room storage r, Secrets storage s) private {
        for (uint8 seat = 0; seat < PLAYERS; seat++) {
            if ((r.bidMask & (uint8(1) << seat)) != 0) continue;
            s.roundBids[r.roundCount] = FHE.asEuint64(0);
            FHE.allowThis(s.roundBids[r.roundCount]);
            r.roundBidder[r.roundCount] = seat;
            r.roundCount++;
            r.bidMask |= uint8(1) << seat;
        }
    }

    // c[k] = true means the lower slot beats (or ties with) the higher slot.
    // Order: (0,1) (0,2) (1,2). Ties favour the earlier bidder.
    function _compare(Secrets storage s) private returns (ebool[3] memory c) {
        c[0] = FHE.ge(s.effBids[0], s.effBids[1]);
        c[1] = FHE.ge(s.effBids[0], s.effBids[2]);
        c[2] = FHE.ge(s.effBids[1], s.effBids[2]);
    }

    // Only the lowest bidder is revealed (ties: the last bidder loses).
    function _computeLoser(Secrets storage s, ebool[3] memory c) private {
        ebool l0 = FHE.and(FHE.not(c[0]), FHE.not(c[1]));
        ebool l1 = FHE.and(c[0], FHE.not(c[2]));
        s.encLoser = FHE.select(l0, FHE.asEuint8(0), FHE.select(l1, FHE.asEuint8(1), FHE.asEuint8(2)));
        FHE.allowThis(s.encLoser);
        FHE.makePubliclyDecryptable(s.encLoser);
    }

    // rank of a slot = number of players who beat it (0 = highest bid)
    function _computeRanks(Secrets storage s, ebool[3] memory c) private {
        euint8 one = FHE.asEuint8(1);
        euint8 zero = FHE.asEuint8(0);
        s.encRanks[0] = FHE.add(FHE.select(c[0], zero, one), FHE.select(c[1], zero, one));
        s.encRanks[1] = FHE.add(FHE.select(c[0], one, zero), FHE.select(c[2], zero, one));
        s.encRanks[2] = FHE.add(FHE.select(c[1], one, zero), FHE.select(c[2], one, zero));
        for (uint8 i = 0; i < 3; i++) {
            FHE.allowThis(s.encRanks[i]);
            FHE.makePubliclyDecryptable(s.encRanks[i]);
        }
    }

    /// Hackathon: highest bid +HACK_BOOST m, middle bid takes the highest bid (GOLD), lowest bid -HACK_PENALTY m.
    function finalizeHackathon(uint256 id, bytes calldata clearValues, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.HackReveal)) revert NotInHackathonReveal();
        bytes32[] memory h = new bytes32[](3);
        for (uint8 i = 0; i < 3; i++) {
            h[i] = FHE.toBytes32(_secrets[id].encRanks[i]);
        }
        FHE.checkSignatures(h, clearValues, proof);
        _applyHackathon(id, r, abi.decode(clearValues, (uint8[3]))); // ranks[slot]: 0 = highest bid
        _payAugments(id, r);
        _resetRound(r);
        _setPhase(id, r, Phase.Racing, 0);
    }

    function _applyHackathon(uint256 id, Room storage r, uint8[3] memory ranks) private {
        uint8 high;
        uint8 mid;
        uint8 low;
        for (uint8 slot = 0; slot < 3; slot++) {
            if (ranks[slot] == 0) high = slot;
            else if (ranks[slot] == 1) mid = slot;
            else low = slot;
        }
        uint8 winner = r.roundBidder[high];
        uint8 middle = r.roundBidder[mid];
        uint8 loser = r.roundBidder[low];
        if (!r.arrived[winner]) r.position[winner] += HACK_BOOST;
        if (!r.arrived[loser]) {
            r.position[loser] = r.position[loser] > HACK_PENALTY ? r.position[loser] - HACK_PENALTY : 0;
        }
        // The middle bidder takes the highest bid. The amount stays encrypted.
        euint64 pot = _secrets[id].roundBids[high];
        FHE.allowTransient(pot, address(gold));
        gold.confidentialTransfer(r.players[middle], pot);
        emit HackathonResult(id, winner, middle, loser);
    }

    function finalizePirates(uint256 id, bytes calldata clearValues, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.PirateReveal)) revert NotInPirateReveal();
        bytes32[] memory h = new bytes32[](1);
        h[0] = FHE.toBytes32(_secrets[id].encLoser);
        FHE.checkSignatures(h, clearValues, proof);
        uint8 seat = r.roundBidder[abi.decode(clearValues, (uint8))];
        emit PirateAttack(id, seat);
        _payAugments(id, r);
        if (!r.arrived[seat]) {
            uint16 dmg = r.boatOf[seat] == ARMORED ? PIRATE_DAMAGE_ARMORED : PIRATE_DAMAGE;
            r.position[seat] = r.position[seat] > dmg ? r.position[seat] - dmg : 0;
        }
        _resetRound(r);
        _setPhase(id, r, Phase.Racing, 0);
    }

    // ---------------------------------------------------------------- Race
    /// ONE transaction plays 3 turns (the front-end replays them one by one), then the roulette draws an event.
    /// If two boats arrive during the sequence, the race stops right there.
    function advanceTurns(uint256 id) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.Racing)) revert NotRacing();
        for (uint8 k = 0; k < 3; k++) {
            r.turn++;
            _moveBoats(r);
            emit TurnAdvanced(id, r.turn, r.position[0], r.position[1], r.position[2]);
            if (r.arrivedCount >= MAX_ARRIVALS) {
                _recordResults(r);
                _setPhase(id, r, Phase.Finished, 0);
                return;
            }
        }
        _startRoulette(id, r);
    }

    function _moveBoats(Room storage r) private {
        uint16[3] memory before = r.position;
        for (uint8 a = 0; a < PLAYERS; a++) {
            if (r.arrived[a]) continue;
            r.position[a] += _speed(r.boatOf[a]);
            if (r.boatOf[a] == MERCHANT) gold.mintTo(r.players[a], MERCHANT_INCOME);
        }

        // Arrivals. When several boats cross the line in the same turn, the one that was ahead before the turn
        // finishes first (then the lower seat). A boat that arrives cannot be pushed back any more.
        while (r.arrivedCount < MAX_ARRIVALS) {
            uint8 next = PLAYERS; // none
            for (uint8 a = 0; a < PLAYERS; a++) {
                if (r.arrived[a] || r.position[a] < TRACK_LENGTH) continue;
                if (next == PLAYERS || before[a] > before[next]) next = a;
            }
            if (next == PLAYERS) break;
            r.arrived[next] = true;
            r.finishOrder[r.arrivedCount] = next;
            r.arrivedCount++;
        }

        // Cannon: every turn, all the other boats still racing go back CANNON_PUSH meters (one push per cannon).
        for (uint8 a = 0; a < PLAYERS; a++) {
            if (r.arrived[a] || r.boatOf[a] != CANNON) continue;
            for (uint8 t = 0; t < PLAYERS; t++) {
                if (t != a && !r.arrived[t]) {
                    r.position[t] = r.position[t] > CANNON_PUSH ? r.position[t] - CANNON_PUSH : 0;
                }
            }
        }
    }

    // ---------------------------------------------------------------- Augmentations
    // Price of the wanted augmentations, computed on the encrypted bit mask (nobody learns what was chosen).
    function _augCost(euint8 mask) private returns (euint64 cost) {
        euint64 zero = FHE.asEuint64(0);
        cost = FHE.select(FHE.ne(FHE.and(mask, AUG_GAMBLER), 0), FHE.asEuint64(COST_GAMBLER), zero);
        cost = FHE.add(cost, FHE.select(FHE.ne(FHE.and(mask, AUG_THIEF), 0), FHE.asEuint64(COST_THIEF), zero));
        cost = FHE.add(cost, FHE.select(FHE.ne(FHE.and(mask, AUG_SURVIVOR), 0), FHE.asEuint64(COST_SURVIVOR), zero));
    }

    // Pays for the augmentations in GOLD. If the player cannot afford all of them, he gets none and pays nothing.
    function _buyAugments(uint256 id, uint8 seat, externalEuint8 augInput, bytes calldata proof) private {
        euint8 want = FHE.and(FHE.fromExternal(augInput, proof), AUG_ALL);
        euint64 cost = _augCost(want);
        FHE.allowTransient(cost, address(gold));
        euint64 paid = gold.confidentialTransferFrom(msg.sender, address(this), cost);
        euint8 owned = FHE.select(FHE.eq(paid, cost), want, FHE.asEuint8(0));
        FHE.allowThis(owned);
        _secrets[id].augs[seat] = owned;
    }

    // Survivor: if you are last in the race (public positions), your bid counts +20% for the ranking.
    function _applySurvivor(Room storage r, Secrets storage s) private {
        uint16 minPos = r.position[0];
        for (uint8 k = 1; k < PLAYERS; k++) if (r.position[k] < minPos) minPos = r.position[k];
        for (uint8 i = 0; i < PLAYERS; i++) {
            euint64 bid = s.roundBids[i];
            uint8 seat = r.roundBidder[i];
            if (r.position[seat] == minPos) {
                ebool has = FHE.ne(FHE.and(s.augs[seat], AUG_SURVIVOR), 0);
                bid = FHE.select(has, FHE.add(bid, FHE.div(bid, 5)), bid);
            }
            s.effBids[i] = bid;
            FHE.allowThis(bid);
        }
    }

    // Gambler and Thief payouts, taken from the pot (the GOLD already bid by everybody).
    function _payAugments(uint256 id, Room storage r) private {
        Secrets storage s = _secrets[id];
        ebool[3] memory between = _between(s);
        euint64 total = FHE.add(FHE.add(s.roundBids[0], s.roundBids[1]), s.roundBids[2]);
        for (uint8 i = 0; i < PLAYERS; i++) {
            uint8 seat = r.roundBidder[i];
            euint64 payout = _payout(s, between[i], total, i, seat);
            FHE.allowTransient(payout, address(gold));
            gold.confidentialTransfer(r.players[seat], payout);
        }
    }

    // between[i] = the bid of slot i is strictly between the two other bids.
    function _between(Secrets storage s) private returns (ebool[3] memory b) {
        euint64 x = s.effBids[0];
        euint64 y = s.effBids[1];
        euint64 z = s.effBids[2];
        ebool g01 = FHE.gt(x, y);
        ebool l01 = FHE.lt(x, y);
        ebool g02 = FHE.gt(x, z);
        ebool l02 = FHE.lt(x, z);
        ebool g12 = FHE.gt(y, z);
        ebool l12 = FHE.lt(y, z);
        b[0] = FHE.or(FHE.and(g01, l02), FHE.and(l01, g02));
        b[1] = FHE.or(FHE.and(l01, l12), FHE.and(g01, g12));
        b[2] = FHE.or(FHE.and(l02, g12), FHE.and(g02, l12));
    }

    function _payout(
        Secrets storage s,
        ebool between,
        euint64 total,
        uint8 slot,
        uint8 seat
    ) private returns (euint64) {
        euint8 augs = s.augs[seat];
        ebool gambler = FHE.and(FHE.ne(FHE.and(augs, AUG_GAMBLER), 0), between);
        ebool thief = FHE.ne(FHE.and(augs, AUG_THIEF), 0);
        euint64 gain = FHE.div(FHE.sub(total, s.roundBids[slot]), 5); // 20% of what the two others paid
        return
            FHE.add(
                FHE.select(gambler, FHE.asEuint64(GAMBLER_REWARD), FHE.asEuint64(0)),
                FHE.select(thief, gain, FHE.asEuint64(0))
            );
    }

    // ---------------------------------------------------------------- Roulette (onchain randomness)
    /// The random number is generated onchain by the Zama protocol, then revealed with a verifiable decryption.
    function _startRoulette(uint256 id, Room storage r) private {
        euint8 e = FHE.randEuint8();
        FHE.allowThis(e);
        FHE.makePubliclyDecryptable(e);
        _secrets[id].eventRoll = e;
        r.startAt = uint64(block.timestamp + ROULETTE_WAIT);
        _setPhase(id, r, Phase.Roulette, 0);
    }

    function finalizeRoulette(uint256 id, bytes calldata clearValues, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.Roulette)) revert NoRouletteNow();
        bytes32[] memory h = new bytes32[](1);
        h[0] = FHE.toBytes32(_secrets[id].eventRoll);
        FHE.checkSignatures(h, clearValues, proof);
        uint8 e = abi.decode(clearValues, (uint8)) % EVENT_COUNT;
        emit EventDrawn(id, e);
        _resetRound(r);
        if (e == 0) {
            _setPhase(id, r, Phase.PirateBidding, BID_TIMEOUT);
        } else if (e == 2) {
            _setPhase(id, r, Phase.HackBidding, BID_TIMEOUT);
        } else {
            r.pickMask = 0; // pickMask = "chose to pay the toll" during the storm
            _setPhase(id, r, Phase.StormChoice, STORM_TIMEOUT);
        }
    }

    // ---------------------------------------------------------------- Storm event
    /// pay = true: pay STORM_COST GOLD (encrypted) and stay in place. pay = false: go back STORM_DAMAGE meters.
    function stormChoose(uint256 id, bool pay) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.StormChoice)) revert NoStormNow();
        uint8 sp = _seatPlusOne[id][msg.sender];
        if (!(sp != 0)) revert NotAPlayer();
        uint8 seat = sp - 1;
        if (!((r.bidMask & (uint8(1) << seat)) == 0)) revert AlreadyChose();
        r.bidMask |= uint8(1) << seat;
        r.roundCount++;

        Secrets storage s = _secrets[id];
        if (pay) {
            r.pickMask |= uint8(1) << seat;
            euint64 cost = FHE.asEuint64(STORM_COST);
            FHE.allowTransient(cost, address(gold));
            euint64 paid = gold.confidentialTransferFrom(msg.sender, address(this), cost); // 0 if you cannot afford it
            ebool ok = FHE.ge(paid, STORM_COST); // paid in full? (stays encrypted until the reveal)
            s.stormCode[seat] = FHE.select(ok, FHE.asEuint8(10 + seat), FHE.asEuint8(seat));
        } else {
            s.stormCode[seat] = FHE.asEuint8(seat);
        }
        FHE.allowThis(s.stormCode[seat]);
        if (r.roundCount == PLAYERS) _startStormReveal(id, r);
    }

    /// Anyone can call it after the deadline: players who did not decide go back (they pay nothing).
    function forceStorm(uint256 id) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.StormChoice)) revert NoStormNow();
        if (!(block.timestamp > r.deadline)) revert WaitForAllChoicesOrTimeout();
        Secrets storage s = _secrets[id];
        for (uint8 seat = 0; seat < PLAYERS; seat++) {
            if ((r.bidMask & (uint8(1) << seat)) != 0) continue;
            s.stormCode[seat] = FHE.asEuint8(seat);
            FHE.allowThis(s.stormCode[seat]);
            r.bidMask |= uint8(1) << seat;
            r.roundCount++;
        }
        _startStormReveal(id, r);
    }

    function _startStormReveal(uint256 id, Room storage r) private {
        for (uint8 i = 0; i < PLAYERS; i++) {
            FHE.makePubliclyDecryptable(_secrets[id].stormCode[i]);
        }
        _setPhase(id, r, Phase.StormReveal, 0);
    }

    function finalizeStorm(uint256 id, bytes calldata clearValues, bytes calldata proof) external {
        Room storage r = _room(id);
        if (!(r.phase == Phase.StormReveal)) revert NotInStormReveal();
        bytes32[] memory h = new bytes32[](3);
        for (uint8 i = 0; i < 3; i++) {
            h[i] = FHE.toBytes32(_secrets[id].stormCode[i]);
        }
        FHE.checkSignatures(h, clearValues, proof);
        uint8[3] memory code = abi.decode(clearValues, (uint8[3]));
        for (uint8 seat = 0; seat < 3; seat++) {
            if (code[seat] < 10 && !r.arrived[seat]) {
                r.position[seat] = r.position[seat] > STORM_DAMAGE ? r.position[seat] - STORM_DAMAGE : 0;
            }
        }
        _resetRound(r);
        r.pickMask = 0;
        _setPhase(id, r, Phase.Racing, 0);
    }

    // ---------------------------------------------------------------- Views
    function getRoom(uint256 id) external view returns (Room memory) {
        return _room(id);
    }

    /// GOLD a player starts every game with: 50 + permanent bonus (+2 per 1st place, -1 per 3rd, never below 0).
    function startGold(address player) public view returns (uint64) {
        return START_GOLD + _stats[player].bonus;
    }

    function getStats(
        address player
    ) external view returns (uint32 first, uint32 second, uint32 third, uint32 bonus, uint64 startingGold) {
        Stats memory s = _stats[player];
        return (s.first, s.second, s.third, s.bonus, startGold(player));
    }

    function getEncryptedBoats(uint256 id) external view returns (euint8[3] memory) {
        return _secrets[id].boatChoices;
    }

    function getEncryptedLoser(uint256 id) external view returns (euint8) {
        return _secrets[id].encLoser;
    }

    function getEncryptedRanks(uint256 id) external view returns (euint8[3] memory) {
        return _secrets[id].encRanks;
    }

    function getEncryptedRoll(uint256 id) external view returns (euint8) {
        return _secrets[id].eventRoll;
    }

    function getEncryptedStorm(uint256 id) external view returns (euint8[3] memory) {
        return _secrets[id].stormCode;
    }

    // ---------------------------------------------------------------- Internals
    function _speed(uint8 boat) private pure returns (uint16) {
        if (boat == BIG_SAIL) return SPEED_BIG_SAIL;
        if (boat == ARMORED) return SPEED_ARMORED;
        if (boat == MERCHANT) return SPEED_MERCHANT;
        return SPEED_CANNON;
    }

    function _room(uint256 id) private view returns (Room storage) {
        if (!(id != 0 && id <= roomCount)) revert NoSuchRoom();
        return _rooms[id];
    }

    function _recordResults(Room storage r) private {
        uint8 first = r.finishOrder[0];
        uint8 second = r.finishOrder[1];
        uint8 third = 3 - first - second; // seats are 0, 1, 2: the missing one
        Stats storage a = _stats[r.players[first]];
        a.first++;
        a.bonus = a.bonus + 2 > MAX_BONUS ? MAX_BONUS : a.bonus + 2; // 1st: +2 permanent GOLD
        _stats[r.players[second]].second++; // 2nd: nothing
        Stats storage c = _stats[r.players[third]];
        c.third++;
        if (c.bonus > 0) c.bonus--; // 3rd: -1 permanent GOLD (the start never goes below 50)
    }

    function _setPhase(uint256 id, Room storage r, Phase p, uint32 timeout) private {
        r.phase = p;
        r.updatedAt = uint64(block.timestamp);
        r.deadline = timeout == 0 ? 0 : uint64(block.timestamp + timeout);
        emit PhaseChanged(id, p);
    }

    function _resetRound(Room storage r) private {
        r.roundCount = 0;
        r.bidMask = 0;
    }
}