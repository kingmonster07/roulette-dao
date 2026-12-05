import { ethers } from 'ethers';

export const CONTRACT_ADDRESS = '0x76F442AAa8EE614A4CE853F73E9E130A42b05EDA';
export const RPC_URL = import.meta.env.VITE_SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com';

export const ABI = [
  'function balances(address) view returns (uint256)',
  'function hasClaimed(address) view returns (bool)',
  'function nextBetId() view returns (uint256)',
  'function bets(uint256) view returns (address player, uint8 betType, uint256 amount, uint8 chosenNumber, bool settled, bool exists)',
  'function betResults(uint256) view returns (uint8)',
  'function claim_chips()',
  'function placeBet(uint8 betType, uint8 chosenNumber, uint256 amount)',
  'event ChipsClaimed(address indexed player, uint256 amount)',
  'event BetPlaced(uint256 indexed betId, uint256 indexed requestId, address indexed player, uint256 amount)',
  'event SpinCompleted(uint256 indexed betId, address indexed player, uint8 result, bool won, uint256 payout)',
];

export const readProvider = new ethers.JsonRpcProvider(RPC_URL, 11155111, { staticNetwork: true });
export const readContract = new ethers.Contract(CONTRACT_ADDRESS, ABI, readProvider);

export function isRed(n) {
  return [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(n);
}

export function resultColor(n) {
  if (n === 0) return 'green';
  return isRed(n) ? 'red' : 'black';
}

export function didWin(kind, chosen, result) {
  if (kind === 4) return chosen === result;
  if (result === 0) return false;
  if (kind === 0) return isRed(result);
  if (kind === 1) return !isRed(result);
  if (kind === 2) return result % 2 === 1;
  if (kind === 3) return result % 2 === 0;
  return false;
}

export function betLabel(kind, chosen) {
  return ['Red', 'Black', 'Odd', 'Even', `Number ${chosen}`][kind] || 'Unknown';
}

export function shorten(value) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}
