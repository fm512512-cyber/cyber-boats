// Minimal ABI of BoatRace V3 (human-readable format, no JSON to copy).
const ROOM =
  "tuple(uint8 phase, uint8 playerCount, uint8 roundCount, uint8 bidMask, uint8 pickMask, uint8 arrivedCount, uint8 turn, uint64 deadline, uint64 startAt, uint64 updatedAt, address[3] players, uint8[3] roundBidder, uint8[3] boatOf, uint16[3] position, bool[3] arrived, uint8[3] finishOrder)";

// ERC-7984 token (only what the front needs)
export const TOKEN_ABI = [
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function setOperator(address operator, uint48 until)",
];

export const BOATRACE_ABI = [
  "function roomCount() view returns (uint256)",
  "function PLAYERS() view returns (uint8)",
  "function createRoom() returns (uint256)",
  "function joinRoom(uint256 id)",
  "function leaveRoom(uint256 id)",
  "function chooseBoat(uint256 id, bytes32 boatInput, bytes32 augInput, bytes proof)",
  "function forceReveal(uint256 id)",
  "function finalizeBoats(uint256 id, bytes clearValues, bytes proof)",
  "function placeBid(uint256 id, bytes32 input, bytes proof)",
  "function closeBidding(uint256 id)",
  "function finalizePirates(uint256 id, bytes clearValues, bytes proof)",
  "function finalizeHackathon(uint256 id, bytes clearValues, bytes proof)",
  "function getEncryptedRanks(uint256 id) view returns (bytes32[3])",
  "function advanceTurns(uint256 id)",
  "function finalizeRoulette(uint256 id, bytes clearValues, bytes proof)",
  "function stormChoose(uint256 id, bool pay)",
  "function forceStorm(uint256 id)",
  "function finalizeStorm(uint256 id, bytes clearValues, bytes proof)",
  "function getEncryptedRoll(uint256 id) view returns (bytes32)",
  "function getEncryptedStorm(uint256 id) view returns (bytes32[3])",
  `function getRoom(uint256 id) view returns (${ROOM})`,
  "function getStats(address player) view returns (uint32 first, uint32 second, uint32 third, uint32 bonus, uint64 startingGold)",
  "function getEncryptedBoats(uint256 id) view returns (bytes32[3])",
  "function getEncryptedLoser(uint256 id) view returns (bytes32)",
  "event RoomCreated(uint256 indexed roomId, address creator)",
  "event PlayerJoined(uint256 indexed roomId, address player, uint8 seat)",
  "event PhaseChanged(uint256 indexed roomId, uint8 phase)",
  "event TurnAdvanced(uint256 indexed roomId, uint8 turn, uint16 p0, uint16 p1, uint16 p2)",
  "event PirateAttack(uint256 indexed roomId, uint8 seat)",
];