
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/Roulette.sol";

import {
    VRFCoordinatorV2_5Mock
} from "@chainlink/contracts/src/v0.8/vrf/mocks/VRFCoordinatorV2_5Mock.sol";

contract RouletteTest is Test {
    Roulette roulette;
    VRFCoordinatorV2_5Mock coordinator;

    address alice = address(0x123);

    uint256 subscriptionId;

    function setUp() public {
        coordinator = new VRFCoordinatorV2_5Mock(
            0.25 ether,
            1e9,
            4e15
        );

        subscriptionId = coordinator.createSubscription();

        coordinator.fundSubscription(
            subscriptionId,
            100 ether
        );

        roulette = new Roulette(
            address(coordinator),
            subscriptionId,
            bytes32(uint256(1))
        );

        coordinator.addConsumer(
            subscriptionId,
            address(roulette)
        );
    }

    function testClaimChips() public {
        vm.prank(alice);
        roulette.claim_chips();

        assertEq(roulette.balances(alice), 1000);
    }

    function testCannotClaimTwice() public {
        vm.startPrank(alice);

        roulette.claim_chips();

        vm.expectRevert("Claimed previously");
        roulette.claim_chips();

        vm.stopPrank();
    }

    function testPlaceBet() public {
        vm.startPrank(alice);

        roulette.claim_chips();
        roulette.placeBet(Roulette.BetType.Red, 0, 100);

        vm.stopPrank();

        assertEq(roulette.balances(alice), 900);
        assertEq(roulette.nextBetId(), 1);
    }

    function testCheckWin() public view {
        assertTrue(
            roulette.checkWin(Roulette.BetType.Red, 0, 18)
        );

        assertFalse(
            roulette.checkWin(Roulette.BetType.Red, 0, 17)
        );

        assertTrue(
            roulette.checkWin(Roulette.BetType.Number, 17, 17)
        );
    }

    function testPayout() public view {
        assertEq(
            roulette.calculatePayout(Roulette.BetType.Red, 100),
            200
        );

        assertEq(
            roulette.calculatePayout(Roulette.BetType.Number, 100),
            3600
        );
    }

    function testFullSpin() public {
        vm.startPrank(alice);

        roulette.claim_chips();
        roulette.placeBet(Roulette.BetType.Red, 0, 100);

        vm.stopPrank();

        uint256 requestId = 1;

        coordinator.fulfillRandomWords(
            requestId,
            address(roulette)
        );

        (
            ,
            ,
            ,
            ,
            bool settled,
            bool exists
        ) = roulette.bets(0);

        assertTrue(settled);
        assertTrue(exists);
        assertTrue(
            roulette.balances(alice) >= 900
        );
    }
    function testLosingBet() public {
        vm.startPrank(alice);
        roulette.claim_chips();
        roulette.placeBet(Roulette.BetType.Red, 0, 100);
        vm.stopPrank();

        coordinator.fulfillRandomWordsWithOverride(1, address(roulette), new uint256[](1));
        assertEq(roulette.balances(alice), 900);
    }
}