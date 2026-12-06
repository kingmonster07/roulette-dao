# RouletteDAO

A decentralized, virtual-chip roulette game built using Solidity, Chainlink VRF, Foundry, Rust, Alloy, React, RainbowKit, and ethers.js.

## Final Project: Rust Companion CLI

The final project extends an existing Solidity roulette contract with a Rust command-line application that interacts directly with the Ethereum Sepolia testnet.

Users can check their chip balance, claim starting chips, place roulette bets, view bet history, and check whether a Chainlink VRF request has settled.

## Deployed Contract

**Network:** Ethereum Sepolia

**Contract:** `0x76F442AAa8EE614A4CE853F73E9E130A42b05EDA`

[View on Sepolia Etherscan](https://sepolia.etherscan.io/address/0x76F442AAa8EE614A4CE853F73E9E130A42b05EDA)

## Running the Rust CLI

Install Rust, then:

```bash
cd roulette-cli
cargo build
cargo test
```

Create a `.env` file based on `.env.example`, supplying a Sepolia RPC URL, the deployed contract address, and a dedicated test-wallet private key.

Never commit private keys.

### CLI Commands

```bash
cargo run -- address
cargo run -- balance
cargo run -- claim
cargo run -- bet red 50
cargo run -- history
cargo run -- status 0
```

## Running the Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Configure the WalletConnect project ID in `frontend/.env` before connecting a wallet.

## Testing

```bash
forge test
```

The Solidity and Rust projects include automated tests. The CLI has also successfully submitted real chip-claim and bet transactions on Sepolia.

## Limitations

Chainlink VRF settlement requires adequate testnet subscription funding. A bet may remain pending until its randomness request is fulfilled. All chips are virtual and have no monetary value.