# RouletteDAO Frontend

A React/Vite frontend for the deployed RouletteDAO virtual-chip smart contract on Ethereum Sepolia, using RainbowKit, Wagmi, and ethers.js v6.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

Open the local URL shown by Vite (usually `http://localhost:5173`).

In `.env`, set:

- `VITE_SEPOLIA_RPC_URL`: your Sepolia HTTPS RPC endpoint (Alchemy recommended). A public fallback is included.
- `VITE_WALLETCONNECT_PROJECT_ID`: a WalletConnect/WalletConnect Cloud project ID, available from https://cloud.reown.com. This is required for full RainbowKit wallet support.

Restart `npm run dev` after editing `.env`.

## Contract

Sepolia: `0x76F442AAa8EE614A4CE853F73E9E130A42b05EDA`

https://sepolia.etherscan.io/address/0x76F442AAa8EE614A4CE853F73E9E130A42b05EDA

The contract address and minimal ABI are in `src/contract.js`.

## Features

- Connect wallets through RainbowKit
- Prompt to switch to Sepolia
- Read chip balance and one-time claim status
- Claim 1,000 free chips
- Place wagers on red, black, odd, even, or any number 0–36
- Show transaction links, recent bets, pending VRF fulfillment, winning numbers, and win/loss status
- Poll on-chain state every nine seconds

## Important limitation

VRF settlement is controlled by Chainlink, not by the website. A successful bet transaction only records the bet and requests randomness. As of the latest local demonstration, the VRF subscription's insufficient balance prevented fulfillment. The frontend displays pending bets until settlement happens; it never invents results. Your test wallet also needs Sepolia ETH for transaction gas. All chip balances are virtual and cannot be redeemed.

## Build

```bash
npm run build
```

The generated `dist/` folder can be hosted on Vercel, Netlify, or similar static-site services. Add the same VITE_ environment variables to your host settings.
