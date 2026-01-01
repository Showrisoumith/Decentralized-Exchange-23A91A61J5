# DEX AMM Project

## Overview
This project is a simplified Decentralized Exchange (DEX) based on the Automated Market Maker (AMM) model, utilizing the constant product formula ($x \times y = k$). It allows users to provide liquidity, earn a 0.3% trading fee, and swap between two ERC-20 tokens (Token A and Token B) in a permissionless manner.

## Features
- **Liquidity Provision:** Users can add Token A and Token B to the pool. The first provider sets the initial price, while subsequent providers must match the current ratio.
- **LP Token Logic:** Liquidity providers receive internal LP shares representing their portion of the pool.
- **Constant Product Swaps:** Token swaps are calculated using the $x \times y = k$ formula.
- **Trading Fees:** A 0.3% fee is applied to every swap, which stays in the pool to reward liquidity providers.
- **Reserves Management:** Internal tracking of reserves ensures accurate price discovery.

## Architecture
- `DEX.sol`: The core logic contract handling swaps, liquidity, and fee math.
- `MockERC20.sol`: A standard ERC-20 implementation used for testing.
- **Integrated LP:** Liquidity shares are managed directly within the DEX contract via a mapping for efficiency and simplicity.

## Mathematical Implementation

### Constant Product Formula
The DEX maintains the invariant $x \times y = k$, where $x$ and $y$ are the reserves of the two tokens. For a swap, the amount of tokens received is calculated so that the product of reserves remains constant (before fees).

### Fee Calculation
A **0.3% fee** is deducted from the input amount before the swap. 
The implementation uses:
`amountInWithFee = amountIn * 997 / 1000`
This ensures the constant $k$ increases slightly over time, which represents the accumulated fees for LPs.

### LP Token Minting
- **Initial:** $Minted = \sqrt{amountA \times amountB}$
- **Subsequent:** $Minted = \frac{amountA}{reserveA} \times totalLiquidity$

## Setup Instructions

### Prerequisites
- Docker and Docker Compose
- Node.js (Optional, for local testing)

### Installation & Testing
1. **Start Docker:**
   ```bash
   docker-compose up -d

2. **Compile:**
   ```bash
   docker-compose exec app npm run compile

3. **Run Tests:**
    ```bash
    docker-compose exec app npm test

4. **Check Coverage:**
    ```bash
    docker-compose exec app npm run coverage

**Security Considerations**

1.ReentrancyGuard: Used on all state-changing functions to prevent reentrancy attacks.

2.Integer Safety: Built using Solidity 0.8.19, which provides native overflow/underflow protection.

3.Access Control: Core functions are designed to be permissionless while protecting internal reserves from direct manipulation.