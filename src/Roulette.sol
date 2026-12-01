
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    VRFConsumerBaseV2Plus
} from "@chainlink/contracts/src/v0.8/vrf/dev/VRFConsumerBaseV2Plus.sol";

import {
    VRFV2PlusClient
} from "@chainlink/contracts/src/v0.8/vrf/dev/libraries/VRFV2PlusClient.sol";

contract Roulette is VRFConsumerBaseV2Plus {

    mapping(address => uint256) public balances;
    mapping(address => bool) public hasClaimed;

    uint256 public constant starting_count = 1000;
    uint256 public constant MAX_BET = 100;

    uint256 public subscriptionId;
    bytes32 public keyHash;

    uint32 public constant CALLBACK_GAS_LIMIT = 200000;
    uint16 public constant REQUEST_CONFIRMATIONS = 3;

    enum BetType {
        Red,
        Black,
        Odd,
        Even,
        Number
    }

    struct Bet {
        address player;
        BetType betType;
        uint256 amount;
        uint8 chosenNumber;
        bool settled;
        bool exists;
    }

    mapping(uint256 => Bet) public bets;
    mapping(uint256 => uint8) public betResults;

    uint256 public nextBetId;

    mapping(uint256 => uint256) public requestToBetId;
    mapping(uint256 => bool) public requestExists;

    event ChipsClaimed(
        address indexed player,
        uint256 amount
    );

    event BetPlaced(
        uint256 indexed betId,
        uint256 indexed requestId,
        address indexed player,
        uint256 amount
    );

    event SpinCompleted(
        uint256 indexed betId,
        address indexed player,
        uint8 result,
        bool won,
        uint256 payout
    );

    constructor(
        address coordinator,
        uint256 _subscriptionId,
        bytes32 _keyHash
    ) VRFConsumerBaseV2Plus(coordinator) {
        subscriptionId = _subscriptionId;
        keyHash = _keyHash;
    }

    function claim_chips() external {
        require(!hasClaimed[msg.sender], "Claimed previously");

        hasClaimed[msg.sender] = true;
        balances[msg.sender] += starting_count;

        emit ChipsClaimed(msg.sender, starting_count);
    }

    function getBalance() external view returns (uint256) {
        return balances[msg.sender];
    }

    function placeBet(
        BetType betType,
        uint8 chosenNumber,
        uint256 amount
    ) external {

        require(amount > 0, "Amount must be more than 0");
        require(amount <= MAX_BET, "Bet too large");
        require(balances[msg.sender] >= amount, "Not enough chips");

        if (betType == BetType.Number) {
            require(chosenNumber <= 36, "Invalid number");
        } else {
            require(chosenNumber == 0, "Number not needed");
        }

        balances[msg.sender] -= amount;

        uint256 betId = nextBetId;

        bets[betId] = Bet({
            player: msg.sender,
            betType: betType,
            amount: amount,
            chosenNumber: chosenNumber,
            settled: false,
            exists: true
        });

        nextBetId++;

        uint256 requestId = s_vrfCoordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subscriptionId,
                requestConfirmations: REQUEST_CONFIRMATIONS,
                callbackGasLimit: CALLBACK_GAS_LIMIT,
                numWords: 1,
                extraArgs: VRFV2PlusClient._argsToBytes(
                    VRFV2PlusClient.ExtraArgsV1({
                        nativePayment: false
                    })
                )
            })
        );

        requestToBetId[requestId] = betId;
        requestExists[requestId] = true;

        emit BetPlaced(
            betId,
            requestId,
            msg.sender,
            amount
        );
    }

    function isRed(uint8 number) public pure returns (bool) {
        require(number <= 36, "Invalid roulette number");

        return (
            number == 1 ||
            number == 3 ||
            number == 5 ||
            number == 7 ||
            number == 9 ||
            number == 12 ||
            number == 14 ||
            number == 16 ||
            number == 18 ||
            number == 19 ||
            number == 21 ||
            number == 23 ||
            number == 25 ||
            number == 27 ||
            number == 30 ||
            number == 32 ||
            number == 34 ||
            number == 36
        );
    }

    function checkWin(
        BetType betType,
        uint8 chosenNumber,
        uint8 result
    ) public pure returns (bool) {
        require(result <= 36, "Invalid result");

        if (betType == BetType.Number) {
            require(chosenNumber <= 36, "Invalid number");
            return chosenNumber == result;
        }

        if (result == 0) {
            return false;
        }

        if (betType == BetType.Red) {
            return isRed(result);
        }

        if (betType == BetType.Black) {
            return !isRed(result);
        }

        if (betType == BetType.Odd) {
            return result % 2 == 1;
        }

        if (betType == BetType.Even) {
            return result % 2 == 0;
        }

        revert("Invalid bet type");
    }

    function calculatePayout(
        BetType betType,
        uint256 amount
    ) public pure returns (uint256) {
        if (betType == BetType.Number) {
            return amount * 36;
        }

        return amount * 2;
    }

    function settleBet(
        uint256 betId,
        uint8 result
    ) internal {

        require(betId < nextBetId, "Bet does not exist");

        Bet storage bet = bets[betId];

        require(bet.exists, "Bet does not exist");
        require(!bet.settled, "Already settled");
        require(result <= 36, "Invalid result");

        bet.settled = true;
        betResults[betId] = result;

        bool won = checkWin(
            bet.betType,
            bet.chosenNumber,
            result
        );

        uint256 payout = 0;

        if (won) {
            payout = calculatePayout(
                bet.betType,
                bet.amount
            );

            balances[bet.player] += payout;
        }

        emit SpinCompleted(
            betId,
            bet.player,
            result,
            won,
            payout
        );
    }

    function fulfillRandomWords(
        uint256 requestId,
        uint256[] calldata randomWords
    ) internal override {

        require(requestExists[requestId], "Unknown request");
        require(randomWords.length > 0, "Missing randomness");

        uint8 result = uint8(randomWords[0] % 37);

        uint256 betId = requestToBetId[requestId];

        settleBet(betId, result);

        delete requestExists[requestId];
        delete requestToBetId[requestId];
    }
}