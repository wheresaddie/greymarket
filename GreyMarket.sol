// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * GreyMarket — Faux Luxury Archive
 * Addie Wagenknecht · Genesis 10 · Spirit Protocol
 *
 * Fully on-chain generative SVG NFT.
 * Each token is a provenance receipt for a counterfeit luxury acquisition.
 *
 * Token types:
 *   - DELIVERED: Open edition · 0.05 ETH · 48 hour mint window
 *   - SEIZED:    1/1 auction  · 0.5 ETH start · seized by CBP
 *   - LOST:      1/1 auction  · 0.5 ETH start · lost in transit
 *
 * Royalties: 10% EIP-2981
 * Proceeds: 0xECcB4E73fd1b3048F4756697D7B255e78fdAEfED
 */

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Royalty.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

contract GreyMarket is ERC721, ERC721Royalty, Ownable {
    using Strings for uint256;
    using Strings for uint16;

    // ── Constants ──────────────────────────────────────────────────────────────
    uint256 public constant OPEN_EDITION_PRICE = 0.05 ether;
    uint256 public constant AUCTION_START_PRICE = 0.5 ether;
    uint48  public constant MINT_WINDOW = 48 hours;
    address public constant PROCEEDS = 0xECcB4E73fd1b3048F4756697D7B255e78fdAEfED;
    uint96  public constant ROYALTY_BPS = 1000; // 10%

    // ── Outcome types ──────────────────────────────────────────────────────────
    enum Outcome { DELIVERED, SEIZED, LOST }

    // ── Receipt data stored on-chain ───────────────────────────────────────────
    struct Receipt {
        string  receiptId;       // "GM-0001"
        string  brand;           // "GUCCI"
        string  item;            // "Messenger Bag — Vintage Canvas"
        string  platform;        // "DHgate"
        string  seller;          // "diy_unique"
        string  origin;          // "Guangzhou, CN"
        string  route;           // "ePacket / standard"
        string  declaredAs;      // "Handbag / personal use"
        string  legalCode;       // "15 U.S.C. § 1124"
        string  outcomeNote;     // "Cleared customs. Arrived day 18."
        uint16  acquisitionPrice; // in USD cents (1770 = $17.70)
        uint16  riskScore;       // 0-100
        uint16  day;             // acquisition day number
        Outcome outcome;
        uint48  mintWindowEnd;   // for open editions: unix timestamp
        bool    auctionSettled;  // for 1/1s
    }

    // ── Storage ────────────────────────────────────────────────────────────────
    uint256 private _nextTokenId;
    uint256 private _nextReceiptId;

    // receiptId → Receipt
    mapping(uint256 => Receipt) public receipts;

    // tokenId → receiptId (multiple tokens can share a receiptId for open editions)
    mapping(uint256 => uint256) public tokenReceipt;

    // receiptId → minted count (open editions)
    mapping(uint256 => uint256) public editionCount;

    // receiptId → auction bids (1/1s)
    mapping(uint256 => address) public highBidder;
    mapping(uint256 => uint256) public highBid;

    // ── Events ─────────────────────────────────────────────────────────────────
    event ReceiptRegistered(uint256 indexed receiptId, string gmId, Outcome outcome);
    event Minted(uint256 indexed tokenId, uint256 indexed receiptId, address minter);
    event BidPlaced(uint256 indexed receiptId, address bidder, uint256 amount);
    event AuctionSettled(uint256 indexed receiptId, address winner, uint256 amount);

    // ── Constructor ────────────────────────────────────────────────────────────
    constructor()
        ERC721("GreyMarket", "GM")
        Ownable(PROCEEDS)
    {
        _setDefaultRoyalty(PROCEEDS, ROYALTY_BPS);
    }

    // ── Owner: Register a new receipt ─────────────────────────────────────────
    // Called by the agent after each acquisition outcome is confirmed
    function registerReceipt(
        string calldata receiptId,
        string calldata brand,
        string calldata item,
        string calldata platform,
        string calldata seller,
        string calldata origin,
        string calldata route,
        string calldata declaredAs,
        string calldata legalCode,
        string calldata outcomeNote,
        uint16 acquisitionPrice,
        uint16 riskScore,
        uint16 day,
        Outcome outcome
    ) external onlyOwner returns (uint256 id) {
        id = _nextReceiptId++;

        uint48 windowEnd = outcome == Outcome.DELIVERED
            ? uint48(block.timestamp + MINT_WINDOW)
            : 0;

        receipts[id] = Receipt({
            receiptId:        receiptId,
            brand:            brand,
            item:             item,
            platform:         platform,
            seller:           seller,
            origin:           origin,
            route:            route,
            declaredAs:       declaredAs,
            legalCode:        legalCode,
            outcomeNote:      outcomeNote,
            acquisitionPrice: acquisitionPrice,
            riskScore:        riskScore,
            day:              day,
            outcome:          outcome,
            mintWindowEnd:    windowEnd,
            auctionSettled:   false
        });

        // For DELIVERED: mint window opens automatically
        // For SEIZED/LOST: 1/1 auction, owner calls settleAuction when ready

        emit ReceiptRegistered(id, receiptId, outcome);
    }

    // ── Mint open edition (DELIVERED) ─────────────────────────────────────────
    function mint(uint256 receiptId) external payable {
        Receipt storage r = receipts[receiptId];
        require(r.outcome == Outcome.DELIVERED, "Not an open edition");
        require(block.timestamp <= r.mintWindowEnd, "Mint window closed");
        require(msg.value >= OPEN_EDITION_PRICE, "Insufficient payment");

        uint256 tokenId = _nextTokenId++;
        tokenReceipt[tokenId] = receiptId;
        editionCount[receiptId]++;
        _safeMint(msg.sender, tokenId);

        emit Minted(tokenId, receiptId, msg.sender);
    }

    // ── Bid on 1/1 auction (SEIZED or LOST) ──────────────────────────────────
    function bid(uint256 receiptId) external payable {
        Receipt storage r = receipts[receiptId];
        require(r.outcome != Outcome.DELIVERED, "Not an auction piece");
        require(!r.auctionSettled, "Auction settled");
        require(msg.value >= AUCTION_START_PRICE, "Below start price");
        require(msg.value > highBid[receiptId], "Below current bid");

        // Refund previous bidder
        address prevBidder = highBidder[receiptId];
        uint256 prevBid = highBid[receiptId];
        if (prevBidder != address(0)) {
            (bool ok,) = prevBidder.call{value: prevBid}("");
            require(ok, "Refund failed");
        }

        highBidder[receiptId] = msg.sender;
        highBid[receiptId] = msg.value;

        emit BidPlaced(receiptId, msg.sender, msg.value);
    }

    // ── Settle 1/1 auction ────────────────────────────────────────────────────
    function settleAuction(uint256 receiptId) external onlyOwner {
        Receipt storage r = receipts[receiptId];
        require(r.outcome != Outcome.DELIVERED, "Not an auction piece");
        require(!r.auctionSettled, "Already settled");
        require(highBidder[receiptId] != address(0), "No bids");

        r.auctionSettled = true;
        uint256 tokenId = _nextTokenId++;
        tokenReceipt[tokenId] = receiptId;
        _safeMint(highBidder[receiptId], tokenId);

        emit AuctionSettled(receiptId, highBidder[receiptId], highBid[receiptId]);
        emit Minted(tokenId, receiptId, highBidder[receiptId]);
    }

    // ── Withdraw proceeds ─────────────────────────────────────────────────────
    function withdraw() external onlyOwner {
        (bool ok,) = PROCEEDS.call{value: address(this).balance}("");
        require(ok, "Withdraw failed");
    }

    // ── On-chain SVG generation ───────────────────────────────────────────────
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        require(tokenId < _nextTokenId, "Token does not exist");
        uint256 rid = tokenReceipt[tokenId];
        Receipt storage r = receipts[rid];

        string memory svg = _buildSVG(r, tokenId, rid);
        string memory json = _buildJSON(r, tokenId, rid, svg);

        return string(abi.encodePacked(
            "data:application/json;base64,",
            Base64.encode(bytes(json))
        ));
    }

    function _outcomeColor(Outcome o) internal pure returns (string memory) {
        if (o == Outcome.DELIVERED)  return "#39d98a";
        if (o == Outcome.SEIZED)     return "#ff4444";
        return "#666055";
    }

    function _outcomeSymbol(Outcome o) internal pure returns (string memory) {
        if (o == Outcome.DELIVERED)  return unicode"✓ DELIVERED";
        if (o == Outcome.SEIZED)     return unicode"✗ SEIZED";
        return "? LOST";
    }

    function _outcomeName(Outcome o) internal pure returns (string memory) {
        if (o == Outcome.DELIVERED) return "DELIVERED";
        if (o == Outcome.SEIZED)    return "SEIZED";
        return "LOST";
    }

    function _priceStr(uint16 cents) internal pure returns (string memory) {
        uint256 dollars = cents / 100;
        uint256 rem = cents % 100;
        if (rem == 0) return string(abi.encodePacked("$", dollars.toString()));
        string memory remStr = rem < 10
            ? string(abi.encodePacked("0", rem.toString()))
            : rem.toString();
        return string(abi.encodePacked("$", dollars.toString(), ".", remStr));
    }

    function _buildSVG(Receipt storage r, uint256 tokenId, uint256 rid) internal view returns (string memory) {
        string memory color = _outcomeColor(r.outcome);
        string memory outcomeStr = _outcomeSymbol(r.outcome);

        // Risk arc calculation
        // Arc from -200deg to outcome position based on riskScore
        // We approximate with a simple progress bar in SVG for contract size

        return string(abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 920">',
            '<rect width="680" height="920" fill="#0a0908"/>',
            _svgGrid(),
            _svgBorders(color),
            _svgHeader(r, tokenId),
            _svgTitle(r, color),
            _svgDataFields(r, color),
            _svgOutcome(r, color, outcomeStr, rid),
            _svgFooter(r, color),
            '</svg>'
        ));
    }

    function _svgGrid() internal pure returns (string memory) {
        return string(abi.encodePacked(
            '<line x1="0" y1="160" x2="680" y2="160" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="0" y1="320" x2="680" y2="320" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="0" y1="480" x2="680" y2="480" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="0" y1="640" x2="680" y2="640" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="0" y1="800" x2="680" y2="800" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="160" y1="0" x2="160" y2="920" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="320" y1="0" x2="320" y2="920" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="480" y1="0" x2="480" y2="920" stroke="#2a2520" stroke-width="0.5"/>',
            '<line x1="600" y1="0" x2="600" y2="920" stroke="#2a2520" stroke-width="0.5"/>'
        ));
    }

    function _svgBorders(string memory color) internal pure returns (string memory) {
        return string(abi.encodePacked(
            '<rect x="1" y="1" width="678" height="918" fill="none" stroke="#3a3530" stroke-width="1"/>',
            '<rect x="6" y="6" width="668" height="908" fill="none" stroke="#2a2520" stroke-width="0.5"/>',
            // corner brackets
            '<line x1="1" y1="1" x2="40" y2="1" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="1" y1="1" x2="1" y2="40" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="679" y1="1" x2="640" y2="1" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="679" y1="1" x2="679" y2="40" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="1" y1="919" x2="40" y2="919" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="1" y1="919" x2="1" y2="880" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="679" y1="919" x2="640" y2="919" stroke="', color, '" stroke-width="1.5"/>',
            '<line x1="679" y1="919" x2="679" y2="880" stroke="', color, '" stroke-width="1.5"/>'
        ));
    }

    function _svgHeader(Receipt storage r, uint256 tokenId) internal view returns (string memory) {
        return string(abi.encodePacked(
            '<text x="32" y="36" font-family="monospace" font-size="9" fill="#5a5550" letter-spacing="0.2em">', r.receiptId, '</text>',
            '<text x="648" y="36" font-family="monospace" font-size="9" fill="#5a5550" text-anchor="end">TOKEN #', tokenId.toString(), '</text>',
            '<text x="340" y="36" font-family="monospace" font-size="9" fill="#3a3530" text-anchor="middle">ETHEREUM MAINNET</text>',
            '<line x1="32" y1="48" x2="648" y2="48" stroke="#3a3530" stroke-width="0.5"/>'
        ));
    }

    function _svgTitle(Receipt storage r, string memory color) internal pure returns (string memory) {
        return string(abi.encodePacked(
            '<text x="32" y="90" font-family="monospace" font-size="10" fill="#5a5550" letter-spacing="0.3em">', r.brand, '</text>',
            '<text x="32" y="136" font-family="Georgia,serif" font-size="36" font-weight="300" fill="#f0ece3" font-style="italic">', r.item, '</text>',
            '<text x="32" y="160" font-family="monospace" font-size="9" fill="#5a5550" letter-spacing="0.1em">Counterfeit goods</text>',
            '<line x1="32" y1="175" x2="648" y2="175" stroke="', color, '" stroke-width="0.5"/>'
        ));
    }

    function _svgDataFields(Receipt storage r, string memory color) internal pure returns (string memory) {
        return string(abi.encodePacked(
            // Price + Risk
            '<text x="32" y="210" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">ACQUISITION</text>',
            '<text x="32" y="232" font-family="monospace" font-size="28" font-weight="300" fill="#f0a500">', _priceStr(r.acquisitionPrice), '</text>',
            '<text x="280" y="210" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">RISK SCORE</text>',
            '<text x="280" y="232" font-family="monospace" font-size="28" font-weight="300" fill="', color, '">', uint256(r.riskScore).toString(), '</text>',
            '<text x="480" y="210" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">DAY</text>',
            '<text x="480" y="232" font-family="monospace" font-size="28" font-weight="300" fill="#f0ece3">', uint256(r.day).toString(), '</text>',
            '<line x1="32" y1="250" x2="648" y2="250" stroke="#2a2520" stroke-width="0.3"/>',
            // Platform + Seller + Origin
            '<text x="32" y="274" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">PLATFORM</text>',
            '<text x="32" y="292" font-family="monospace" font-size="13" fill="#f0ece3">', r.platform, '</text>',
            '<text x="240" y="274" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">SELLER</text>',
            '<text x="240" y="292" font-family="monospace" font-size="13" fill="#f0ece3">', r.seller, '</text>',
            '<text x="460" y="274" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">ORIGIN</text>',
            '<text x="460" y="292" font-family="monospace" font-size="13" fill="#f0ece3">', r.origin, '</text>',
            '<line x1="32" y1="308" x2="648" y2="308" stroke="#2a2520" stroke-width="0.3"/>',
            // Route + Declared as
            '<text x="32" y="332" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">ROUTE</text>',
            '<text x="32" y="350" font-family="monospace" font-size="13" fill="#f0ece3">', r.route, '</text>',
            '<text x="320" y="332" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">DECLARED AS</text>',
            '<text x="320" y="350" font-family="monospace" font-size="13" fill="#f0ece3">', r.declaredAs, '</text>',
            '<line x1="32" y1="366" x2="648" y2="366" stroke="#2a2520" stroke-width="0.3"/>',
            // Legal
            '<text x="32" y="390" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.2em">LEGAL CODE</text>',
            '<text x="32" y="408" font-family="monospace" font-size="13" fill="#f0ece3">', r.legalCode, '</text>',
            '<line x1="32" y1="424" x2="648" y2="424" stroke="#3a3530" stroke-width="0.5"/>'
        ));
    }

    function _svgOutcome(Receipt storage r, string memory color, string memory outcomeStr, uint256 rid) internal view returns (string memory) {
        // Watermark
        string memory watermark = r.outcome == Outcome.SEIZED
            ? "SEIZED BY CBP"
            : r.outcome == Outcome.LOST
            ? "LOST IN TRANSIT"
            : "CLEARED CUSTOMS";

        // Edition info
        string memory editionInfo = r.outcome == Outcome.DELIVERED
            ? string(abi.encodePacked("EDITION ", editionCount[rid].toString()))
            : "1 OF 1";

        return string(abi.encodePacked(
            // watermark
            '<text x="340" y="580" font-family="monospace" font-size="72" fill="#1a1815" text-anchor="middle" transform="rotate(-25 340 580)">', watermark, '</text>',
            // outcome box
            '<rect x="32" y="448" width="220" height="40" fill="none" stroke="', color, '" stroke-width="1"/>',
            '<text x="142" y="474" font-family="monospace" font-size="11" fill="', color, '" text-anchor="middle" letter-spacing="0.2em">', outcomeStr, '</text>',
            // outcome note
            '<text x="270" y="474" font-family="monospace" font-size="9" fill="#5a5550">', r.outcomeNote, '</text>',
            '<line x1="32" y1="504" x2="648" y2="504" stroke="#2a2520" stroke-width="0.3"/>',
            // edition
            '<text x="648" y="474" font-family="monospace" font-size="9" fill="#3a3530" text-anchor="end">', editionInfo, '</text>'
        ));
    }

    function _svgFooter(Receipt storage r, string memory color) internal pure returns (string memory) {
        return string(abi.encodePacked(
            // Risk bar
            '<text x="32" y="540" font-family="monospace" font-size="8" fill="#5a5550" letter-spacing="0.15em">DETECTION RISK</text>',
            '<rect x="32" y="550" width="616" height="4" fill="#2a2520"/>',
            '<rect x="32" y="550" width="', uint256(r.riskScore * 616 / 100).toString(), '" height="4" fill="', color, '"/>',
            // Provenance label
            '<text x="32" y="590" font-family="monospace" font-size="8" fill="#3a3530" letter-spacing="0.2em">ON-CHAIN PROVENANCE · GREYMARKET · ADDIE WAGENKNECHT</text>',
            '<line x1="32" y1="600" x2="648" y2="600" stroke="#2a2520" stroke-width="0.3"/>',
            // Legal footer
            '<text x="32" y="630" font-family="monospace" font-size="8" fill="#3a3530">', r.legalCode, ' · Counterfeit goods · Fully documented</text>',
            '<text x="32" y="650" font-family="monospace" font-size="8" fill="#3a3530">Legally questionable. Cryptographically exact. Culturally inevitable.</text>',
            '<line x1="32" y1="664" x2="648" y2="664" stroke="#3a3530" stroke-width="0.5"/>',
            // Signature
            '<text x="340" y="700" font-family="Georgia,serif" font-size="22" fill="#3a3530" text-anchor="middle" font-style="italic">GreyMarket</text>',
            '<text x="340" y="722" font-family="monospace" font-size="8" fill="#2a2520" text-anchor="middle" letter-spacing="0.3em">GENESIS 10 · SPIRIT PROTOCOL · ETHEREUM</text>'
        ));
    }

    function _buildJSON(
        Receipt storage r,
        uint256 tokenId,
        uint256 rid,
        string memory svg
    ) internal view returns (string memory) {
        string memory imageData = string(abi.encodePacked(
            "data:image/svg+xml;base64,",
            Base64.encode(bytes(svg))
        ));

        string memory outcomeStr = _outcomeName(r.outcome);
        string memory editionStr = r.outcome == Outcome.DELIVERED
            ? editionCount[rid].toString()
            : "1";

        return string(abi.encodePacked(
            '{"name":"', r.receiptId, ' \u2014 ', r.brand, ' ', r.item, '",',
            '"description":"GreyMarket acquisition receipt. ', r.brand, ' ', r.item,
            ' purchased for ', _priceStr(r.acquisitionPrice), ' via ', r.platform,
            '. Outcome: ', outcomeStr, '. ', r.outcomeNote,
            ' Addie Wagenknecht, Genesis 10, Spirit Protocol.",',
            '"image":"', imageData, '",',
            '"attributes":[',
            '{"trait_type":"Brand","value":"', r.brand, '"},',
            '{"trait_type":"Platform","value":"', r.platform, '"},',
            '{"trait_type":"Outcome","value":"', outcomeStr, '"},',
            '{"trait_type":"Risk Score","value":', uint256(r.riskScore).toString(), '},',
            '{"trait_type":"Acquisition Day","value":', uint256(r.day).toString(), '},',
            '{"trait_type":"Origin","value":"', r.origin, '"},',
            '{"trait_type":"Route","value":"', r.route, '"},',
            '{"trait_type":"Legal Code","value":"', r.legalCode, '"},',
            '{"trait_type":"Edition","value":', editionStr, '},',
            '{"trait_type":"Token ID","value":', tokenId.toString(), '}',
            ']}'
        ));
    }

    // ── ERC-165 override ───────────────────────────────────────────────────────
    function supportsInterface(bytes4 interfaceId)
        public view override(ERC721, ERC721Royalty)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    // ── View helpers ───────────────────────────────────────────────────────────
    function mintWindowOpen(uint256 receiptId) external view returns (bool) {
        Receipt storage r = receipts[receiptId];
        return r.outcome == Outcome.DELIVERED && block.timestamp <= r.mintWindowEnd;
    }

    function timeRemainingInWindow(uint256 receiptId) external view returns (uint256) {
        Receipt storage r = receipts[receiptId];
        if (block.timestamp >= r.mintWindowEnd) return 0;
        return r.mintWindowEnd - block.timestamp;
    }

    receive() external payable {}
}
