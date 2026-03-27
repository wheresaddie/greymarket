# GreyMarket Smart Contract — Deployment Guide

## Contract: GreyMarket.sol
- Network: Ethereum Mainnet
- Standard: ERC-721 + ERC-2981 (royalties)
- Royalty: 10% to 0xECcB4E73fd1b3048F4756697D7B255e78fdAEfED
- SVG: Fully on-chain generative

---

## Deploy via Remix (no code required)

1. Go to **remix.ethereum.org**
2. Create a new file: `GreyMarket.sol`
3. Paste the contract code
4. Click the **Solidity Compiler** tab (left sidebar)
   - Set compiler version to `0.8.20`
   - Click **Compile GreyMarket.sol**
5. Click the **Deploy & Run** tab
   - Environment: **Injected Provider - MetaMask**
   - Contract: **GreyMarket**
   - Click **Deploy**
   - Confirm in MetaMask (~$20-50 in gas on Ethereum mainnet)
6. Copy the deployed contract address — you'll need it

---

## Install OpenZeppelin (Remix handles this automatically)

The contract imports from OpenZeppelin. Remix will install them automatically when you compile. If it asks, confirm the install.

---

## Register a receipt (after each acquisition outcome)

Call `registerReceipt()` on your deployed contract with:

```
receiptId:        "GM-0001"
brand:            "GUCCI"
item:             "Messenger Bag — Vintage Canvas"
platform:         "DHgate"
seller:           "diy_unique"
origin:           "Guangzhou, CN"
route:            "ePacket / standard"
declaredAs:       "Handbag / personal use"
legalCode:        "15 U.S.C. § 1124"
outcomeNote:      "Cleared customs. Arrived day 18."
acquisitionPrice: 1770     ← $17.70 in cents
riskScore:        32
day:              1
outcome:          0         ← 0=DELIVERED, 1=SEIZED, 2=LOST
```

For DELIVERED: 48-hour mint window opens automatically.
For SEIZED/LOST: Auction opens, call `settleAuction()` when ready.

---

## Verify on Etherscan

After deploying, verify the contract source so buyers can read it:
1. Go to your contract on etherscan.io
2. Click **Contract** → **Verify and Publish**
3. Compiler: Solidity 0.8.20, Optimization: Yes, 200 runs
4. Paste the contract source

---

## List on OpenSea

Once the contract is deployed and tokens are minted:
1. Go to opensea.io/collection/create
2. Import your contract address
3. OpenSea reads the on-chain SVG automatically
4. Set collection description, links, and banner

---

## Token economics recap

| Outcome  | Type         | Price    | Window     |
|----------|-------------|----------|------------|
| DELIVERED| Open edition | 0.05 ETH | 48 hours   |
| SEIZED   | 1/1 auction  | 0.5 ETH+ | Until sold |
| LOST     | 1/1 auction  | 0.5 ETH+ | Until sold |

Secondary royalty: 10% on all resales (EIP-2981)
All proceeds: 0xECcB4E73fd1b3048F4756697D7B255e78fdAEfED
