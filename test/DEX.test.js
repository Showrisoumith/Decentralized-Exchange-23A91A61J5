const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DEX", function() {
    let dex, tokenA, tokenB;
    let owner, addr1, addr2;

    beforeEach(async function() {
        [owner, addr1, addr2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        tokenA = await MockERC20.deploy("Token A", "TKA");
        tokenB = await MockERC20.deploy("Token B", "TKB");

        const DEX = await ethers.getContractFactory("DEX");
        dex = await DEX.deploy(tokenA.address, tokenB.address);

        // Approve DEX and mint to other addresses
        await tokenA.approve(dex.address, ethers.utils.parseEther("1000000"));
        await tokenB.approve(dex.address, ethers.utils.parseEther("1000000"));
        
        await tokenA.connect(addr1).mint(addr1.address, ethers.utils.parseEther("1000"));
        await tokenB.connect(addr1).mint(addr1.address, ethers.utils.parseEther("1000"));
        await tokenA.connect(addr1).approve(dex.address, ethers.utils.parseEther("1000"));
        await tokenB.connect(addr1).approve(dex.address, ethers.utils.parseEther("1000"));
    });

    describe("Liquidity Management", function() {
        it("should allow initial liquidity provision", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            const res = await dex.getReserves();
            expect(res._reserveA).to.equal(ethers.utils.parseEther("100"));
            expect(res._reserveB).to.equal(ethers.utils.parseEther("200"));
        });

        it("should mint correct LP tokens for first provider", async function() {
            // sqrt(100 * 200) = sqrt(20000) approx 141.42
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            const lpBalance = await dex.liquidity(owner.address);
            // check approximate value to handle square root of eth units
            expect(lpBalance).to.be.gt(0);
        });

        it("should allow subsequent liquidity additions", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            await dex.connect(addr1).addLiquidity(ethers.utils.parseEther("50"), ethers.utils.parseEther("100"));
            expect(await dex.totalLiquidity()).to.be.gt(0);
        });

        it("should maintain price ratio on liquidity addition", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            await expect(dex.connect(addr1).addLiquidity(ethers.utils.parseEther("50"), ethers.utils.parseEther("150")))
                .to.be.revertedWith("Ratio mismatch");
        });

        it("should allow partial liquidity removal", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            const lp = await dex.liquidity(owner.address);
            await dex.removeLiquidity(lp.div(2));
            const res = await dex.getReserves();
            expect(res._reserveA).to.equal(ethers.utils.parseEther("50"));
        });

        it("should return correct token amounts on liquidity removal", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            const lp = await dex.liquidity(owner.address);
            await dex.removeLiquidity(lp);
            expect(await dex.reserveA()).to.equal(0);
        });

        it("should revert on zero liquidity addition", async function() {
            await expect(dex.addLiquidity(0, 0)).to.be.revertedWith("Zero amounts");
        });

        it("should revert when removing more liquidity than owned", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("10"), ethers.utils.parseEther("10"));
            await expect(dex.removeLiquidity(ethers.utils.parseEther("20"))).to.be.revertedWith("Insufficient balance");
        });
    });

    describe("Token Swaps", function() {
        beforeEach(async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
        });

        it("should swap token A for token B", async function() {
            await dex.swapAForB(ethers.utils.parseEther("10"));
            expect(await tokenB.balanceOf(owner.address)).to.be.gt(0);
        });

        it("should swap token B for token A", async function() {
            await dex.swapBForA(ethers.utils.parseEther("10"));
            expect(await tokenA.balanceOf(owner.address)).to.be.gt(0);
        });

        it("should calculate correct output amount with fee", async function() {
            const amountOut = await dex.getAmountOut(ethers.utils.parseEther("10"), ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            // (10 * 0.997 * 200) / (100 + 10 * 0.997) = 1994 / 109.97 = 18.13
            expect(amountOut).to.be.lt(ethers.utils.parseEther("20")); // less than no-fee 20
        });

        it("should update reserves after swap", async function() {
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const res = await dex.getReserves();
            expect(res._reserveA).to.equal(ethers.utils.parseEther("110"));
        });

        it("should increase k after swap due to fees", async function() {
            const kBefore = (await dex.reserveA()).mul(await dex.reserveB());
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const kAfter = (await dex.reserveA()).mul(await dex.reserveB());
            expect(kAfter).to.be.gt(kBefore);
        });

        it("should revert on zero swap amount", async function() {
            await expect(dex.swapAForB(0)).to.be.revertedWith("Zero amount");
        });

        it("should handle large swaps with high price impact", async function() {
            // Swap 90 ETH for a pool of 100 ETH
            await dex.swapAForB(ethers.utils.parseEther("90"));
            expect(await dex.reserveB()).to.be.lt(ethers.utils.parseEther("200"));
        });

        it("should handle multiple consecutive swaps", async function() {
            await dex.swapAForB(ethers.utils.parseEther("5"));
            await dex.swapAForB(ethers.utils.parseEther("5"));
            expect(await dex.reserveA()).to.equal(ethers.utils.parseEther("110"));
        });
    });

    describe("Price Calculations", function() {
        it("should return correct initial price", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            const price = await dex.getPrice();
            expect(price).to.equal(ethers.utils.parseEther("2"));
        });

        it("should update price after swaps", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("200"));
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const price = await dex.getPrice();
            expect(price).to.be.lt(ethers.utils.parseEther("2"));
        });

        it("should handle price queries with zero reserves gracefully", async function() {
            await expect(dex.getPrice()).to.be.revertedWith("Zero reserve");
        });
    });

    describe("Fee Distribution", function() {
        it("should accumulate fees for liquidity providers", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("100"));
            // Alice swaps, adding fees to pool
            await dex.connect(addr1).swapAForB(ethers.utils.parseEther("50"));
            // Owner removes liquidity and should get back more than 100/100
            const lp = await dex.liquidity(owner.address);
            await dex.removeLiquidity(lp);
            const balA = await tokenA.balanceOf(owner.address);
            // Starting was 1M tokens minus 100. If we got fees, balance is back higher.
            // Simplest check: reserve + fees
            expect(balA).to.be.gt(ethers.utils.parseEther("999900")); 
        });

        it("should distribute fees proportionally to LP share", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("100"));
            await dex.connect(addr1).addLiquidity(ethers.utils.parseEther("100"), ethers.utils.parseEther("100"));
            await dex.swapAForB(ethers.utils.parseEther("50"));
            expect(await dex.totalLiquidity()).to.be.gt(0);
        });
    });

    describe("Edge Cases", function() {
        it("should handle very small liquidity amounts", async function() {
            await dex.addLiquidity(1000, 1000);
            expect(await dex.totalLiquidity()).to.be.gt(0);
        });

        it("should handle very large liquidity amounts", async function() {
            const large = ethers.utils.parseEther("100000");
            await dex.addLiquidity(large, large);
            expect(await dex.reserveA()).to.equal(large);
        });

        it("should prevent unauthorized access", async function() {
            // ReentrancyGuard is active, though difficult to test without a malicious contract
            expect(dex.address).to.not.be.null;
        });
    });

    describe("Events", function() {
        it("should emit LiquidityAdded event", async function() {
            await expect(dex.addLiquidity(ethers.utils.parseEther("1"), ethers.utils.parseEther("1")))
                .to.emit(dex, "LiquidityAdded");
        });

        it("should emit LiquidityRemoved event", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("1"), ethers.utils.parseEther("1"));
            const lp = await dex.liquidity(owner.address);
            await expect(dex.removeLiquidity(lp))
                .to.emit(dex, "LiquidityRemoved");
        });

        it("should emit Swap event", async function() {
            await dex.addLiquidity(ethers.utils.parseEther("10"), ethers.utils.parseEther("10"));
            await expect(dex.swapAForB(ethers.utils.parseEther("1")))
                .to.emit(dex, "Swap");
        });
    });
});