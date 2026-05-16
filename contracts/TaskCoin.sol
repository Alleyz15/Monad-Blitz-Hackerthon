// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title TaskCoin
 * @notice TASK — the ERC-20 reward token of the Tyeso education platform.
 *
 * Minting policy:
 *   - The contract `owner` (admin wallet) can mint at any time.
 *   - The admin assigns the `platform` address (TyesoPlatform contract) which is
 *     also allowed to mint. This is how new rewards get created on demand when
 *     escrow gets funded, without the admin needing to pre-mint a fixed supply.
 *   - In production a fixed cap or a more elaborate role system would be used,
 *     but for the hackathon MVP this is the simplest working model.
 */
contract TaskCoin is ERC20, Ownable {
    address public platform;

    event PlatformSet(address indexed platform);

    constructor(address admin) ERC20("Tyeso Task Coin", "TASK") Ownable(admin) {}

    /**
     * @notice Admin wires the platform contract address. Can be called once.
     * @dev Idempotent in the sense that admin can re-point it if the platform
     *      contract ever gets redeployed during the hackathon.
     */
    function setPlatform(address _platform) external onlyOwner {
        require(_platform != address(0), "platform=0");
        platform = _platform;
        emit PlatformSet(_platform);
    }

    /**
     * @notice Mint TASK coins. Callable by admin or by the platform contract.
     */
    function mint(address to, uint256 amount) external {
        require(
            msg.sender == owner() || msg.sender == platform,
            "TaskCoin: not authorised"
        );
        _mint(to, amount);
    }
}
