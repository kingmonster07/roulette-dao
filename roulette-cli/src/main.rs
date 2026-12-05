use alloy::{
    primitives::{Address, U256},
    providers::{Provider, ProviderBuilder},
    signers::local::PrivateKeySigner,
    sol,
};
use clap::{Parser, Subcommand};
use eyre::{bail, eyre, Result, WrapErr};
use std::{env, str::FromStr};

sol! {
    #[sol(rpc)]
    contract Roulette {
        function balances(address player) external view returns (uint256);
        function hasClaimed(address player) external view returns (bool);
        function nextBetId() external view returns (uint256);
        function betResults(uint256 betId) external view returns (uint8);
        function bets(uint256 betId) external view returns (
            address player,
            uint8 betType,
            uint256 amount,
            uint8 chosenNumber,
            bool settled,
            bool exists
        );
        function claim_chips() external;
        function placeBet(uint8 betType, uint8 chosenNumber, uint256 amount) external;
    }
}

#[derive(Parser)]
#[command(name = "roulette", version, about = "RouletteDAO Rust CLI")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    Address,
    Balance,
    Claim,
    Bet {
        kind: String,
        amount: u64,
        #[arg(long)]
        number: Option<u8>,
    },
    Status {
        bet_id: u64,
    },
    History {
        #[arg(long, default_value_t = 20)]
        limit: u64,
    },
}

fn parse_bet(kind: &str, number: Option<u8>) -> Result<(u8, u8)> {
    match kind.to_ascii_lowercase().as_str() {
        "red" if number.is_none() => Ok((0, 0)),
        "black" if number.is_none() => Ok((1, 0)),
        "odd" if number.is_none() => Ok((2, 0)),
        "even" if number.is_none() => Ok((3, 0)),
        "number" => match number {
            Some(n) if n <= 36 => Ok((4, n)),
            _ => bail!("Use --number with a value from 0 to 36"),
        },
        "red" | "black" | "odd" | "even" => {
            bail!("--number only works with number bets")
        }
        _ => bail!("Choose red, black, odd, even, or number"),
    }
}

fn bet_label(kind: u8, number: u8) -> String {
    match kind {
        0 => "Red".to_string(),
        1 => "Black".to_string(),
        2 => "Odd".to_string(),
        3 => "Even".to_string(),
        4 => format!("Number {number}"),
        _ => "Unknown".to_string(),
    }
}

fn is_red(number: u8) -> bool {
    matches!(
        number,
        1 | 3 | 5 | 7 | 9 | 12 | 14 | 16 | 18 |
        19 | 21 | 23 | 25 | 27 | 30 | 32 | 34 | 36
    )
}

fn won(kind: u8, chosen: u8, result: u8) -> bool {
    if result > 36 {
        return false;
    }

    if kind == 4 {
        return chosen == result;
    }

    if result == 0 {
        return false;
    }

    match kind {
        0 => is_red(result),
        1 => !is_red(result),
        2 => result % 2 == 1,
        3 => result % 2 == 0,
        _ => false,
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::dotenv().ok();

    let cli = Cli::parse();

    let rpc_url = env::var("RPC_URL")
        .wrap_err("Missing RPC_URL in .env")?;

    let contract_address = Address::from_str(
        &env::var("CONTRACT_ADDRESS")
            .wrap_err("Missing CONTRACT_ADDRESS in .env")?,
    )?;

    let private_key = env::var("PRIVATE_KEY")
        .wrap_err("Missing PRIVATE_KEY in .env")?;

    let signer: PrivateKeySigner = private_key.parse()?;
    let my_address = signer.address();

    let provider = ProviderBuilder::new()
        .wallet(signer)
        .connect_http(rpc_url.parse()?);

    let chain_id = provider.get_chain_id().await?;

    if chain_id != 11155111 {
        bail!("Expected Sepolia, got chain ID {chain_id}");
    }

    let code = provider.get_code_at(contract_address).await?;

    if code.is_empty() {
        bail!("No contract found at {contract_address}");
    }

    let roulette = Roulette::new(contract_address, &provider);

    match cli.command {
        Command::Address => {
            println!("Wallet: {my_address}");
            println!("Contract: {contract_address}");
            println!("Chain: Sepolia");
        }

        Command::Balance => {
            let balance = roulette
                .balances(my_address)
                .call()
                .await?;

            println!("Balance: {balance} chips");
        }

        Command::Claim => {
            let claimed = roulette
                .hasClaimed(my_address)
                .call()
                .await?;

            if claimed {
                bail!("You already claimed your chips");
            }

            let receipt = roulette
                .claim_chips()
                .send()
                .await?
                .get_receipt()
                .await?;

            if !receipt.status() {
                bail!("Claim transaction failed");
            }

            println!("Transaction: {}", receipt.transaction_hash);
            println!("Successfully claimed chips");
        }

        Command::Bet {
            kind,
            amount,
            number,
        } => {
            let (bet_type, chosen_number) =
                parse_bet(&kind, number)?;

            if amount == 0 || amount > 100 {
                bail!("Bet must be between 1 and 100 chips");
            }

            let balance = roulette
                .balances(my_address)
                .call()
                .await?;

            if balance < U256::from(amount) {
                bail!("Not enough chips");
            }

            let receipt = roulette
                .placeBet(
                    bet_type,
                    chosen_number,
                    U256::from(amount),
                )
                .send()
                .await?
                .get_receipt()
                .await?;

            if !receipt.status() {
                bail!("Bet transaction failed");
            }

            println!("Bet placed successfully");
            println!("Transaction: {}", receipt.transaction_hash);
            println!("Waiting for Chainlink randomness");
            println!("Use history and status to check the result");
        }

        Command::Status { bet_id } => {
            let id = U256::from(bet_id);

            let total = roulette.nextBetId().call().await?;

            if id >= total {
                bail!("Bet does not exist");
            }

            let bet = roulette.bets(id).call().await?;

            println!("Bet #{bet_id}");
            println!("Player: {}", bet.player);
            println!("Amount: {} chips", bet.amount);
            println!(
                "Type: {}",
                bet_label(bet.betType, bet.chosenNumber)
            );

            if bet.settled {
                let result = roulette
                    .betResults(id)
                    .call()
                    .await?;

                println!("Result: {result}");

                if won(bet.betType, bet.chosenNumber, result) {
                    println!("You won!");
                } else {
                    println!("You lost");
                }
            } else {
                println!("Pending Chainlink randomness");
            }
        }

        Command::History { limit } => {
            let total = roulette.nextBetId().call().await?;

            let end: u64 = total
                .try_into()
                .map_err(|_| eyre!("Too many bets"))?;

            let start = end.saturating_sub(limit.min(500));

            for id in (start..end).rev() {
                let bet = roulette
                    .bets(U256::from(id))
                    .call()
                    .await?;

                if bet.player != my_address || !bet.exists {
                    continue;
                }

                let label =
                    bet_label(bet.betType, bet.chosenNumber);

                if bet.settled {
                    let result = roulette
                        .betResults(U256::from(id))
                        .call()
                        .await?;

                    let outcome = if won(
                        bet.betType,
                        bet.chosenNumber,
                        result,
                    ) {
                        "WIN"
                    } else {
                        "LOSS"
                    };

                    println!(
                        "#{id}: {label}, {} chips, result {result}, {outcome}",
                        bet.amount
                    );
                } else {
                    println!(
                        "#{id}: {label}, {} chips, PENDING",
                        bet.amount
                    );
                }
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bet_parsing() {
        assert_eq!(parse_bet("red", None).unwrap(), (0, 0));
        assert_eq!(parse_bet("black", None).unwrap(), (1, 0));
        assert_eq!(parse_bet("number", Some(17)).unwrap(), (4, 17));
        assert!(parse_bet("number", Some(37)).is_err());
    }

    #[test]
    fn test_roulette_outcomes() {
        assert!(won(0, 0, 18));
        assert!(!won(0, 0, 17));
        assert!(!won(0, 0, 0));
        assert!(won(4, 17, 17));
        assert!(won(4, 0, 0));
    }
}
