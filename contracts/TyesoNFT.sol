// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

/**
 * @title TyesoNFT
 * @notice ERC-721 badge minted to a participant when they pass a Tyeso task.
 *
 * Each badge carries on-chain metadata describing what was completed
 * (task title, season, theme, AI score at time of award, completion timestamp).
 * The badge cannot be revoked — it lives in the participant's wallet forever.
 *
 * Minting is restricted to the configured platform contract or the admin.
 * `hasClaimed[taskId][wallet]` guarantees one badge per (task, wallet) pair.
 */
contract TyesoNFT is ERC721, Ownable {
    using Strings for uint256;

    struct BadgeMetadata {
        string taskTitle;
        string season;
        string theme;
        uint256 taskId;
        uint256 score; // AI score 0-100, or 100 for non-AI tasks
        uint256 completedAt; // block timestamp
    }

    address public platform;
    uint256 public nextTokenId = 1;

    // taskId => wallet => already minted for this task
    mapping(uint256 => mapping(address => bool)) public hasClaimed;
    // tokenId => metadata
    mapping(uint256 => BadgeMetadata) public badgeOf;

    event PlatformSet(address indexed platform);
    event BadgeMinted(
        address indexed to,
        uint256 indexed taskId,
        uint256 indexed tokenId,
        uint256 score
    );

    constructor(address admin) ERC721("Tyeso Badge", "TYESO") Ownable(admin) {}

    function setPlatform(address _platform) external onlyOwner {
        require(_platform != address(0), "platform=0");
        platform = _platform;
        emit PlatformSet(_platform);
    }

    /**
     * @notice Mint a badge for a (task, wallet) pair. Only the platform
     *         contract or the admin can call. Reverts on duplicate claim.
     */
    function mintBadge(
        address to,
        BadgeMetadata calldata meta
    ) external returns (uint256 tokenId) {
        require(
            msg.sender == owner() || msg.sender == platform,
            "TyesoNFT: not authorised"
        );
        require(!hasClaimed[meta.taskId][to], "TyesoNFT: already claimed");

        hasClaimed[meta.taskId][to] = true;
        tokenId = nextTokenId++;
        badgeOf[tokenId] = meta;
        _safeMint(to, tokenId);

        emit BadgeMinted(to, meta.taskId, tokenId, meta.score);
    }

    /**
     * @notice On-chain tokenURI: base64-encoded JSON containing the badge
     *         metadata. Means wallets like MetaMask can render the badge
     *         without us hosting a metadata server.
     */
    function tokenURI(uint256 tokenId)
        public
        view
        override
        returns (string memory)
    {
        _requireOwned(tokenId);
        BadgeMetadata memory m = badgeOf[tokenId];

        string memory json = string(
            abi.encodePacked(
                '{"name":"',
                m.taskTitle,
                ' - ',
                m.season,
                '",',
                '"description":"Tyeso achievement badge. Theme: ',
                m.theme,
                '. Score: ',
                m.score.toString(),
                '/100. Awarded at block timestamp ',
                m.completedAt.toString(),
                '.",',
                '"attributes":[',
                '{"trait_type":"Task","value":"',
                m.taskTitle,
                '"},',
                '{"trait_type":"Season","value":"',
                m.season,
                '"},',
                '{"trait_type":"Theme","value":"',
                m.theme,
                '"},',
                '{"trait_type":"Score","value":',
                m.score.toString(),
                '},',
                '{"trait_type":"TaskId","value":',
                m.taskId.toString(),
                '},',
                '{"trait_type":"CompletedAt","value":',
                m.completedAt.toString(),
                '}]}'
            )
        );

        return
            string(
                abi.encodePacked(
                    "data:application/json;base64,",
                    Base64.encode(bytes(json))
                )
            );
    }
}
