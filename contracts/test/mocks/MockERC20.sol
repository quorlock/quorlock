// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Minimal ERC-20 standing in for USDG (6 decimals).
contract MockERC20 {
    string public name = "Mock USDG";
    string public symbol = "mUSDG";
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// @dev Target whose call always reverts, and one that burns a fixed amount of gas.
contract Target {
    uint256 public hits;

    function fail() external pure {
        revert("target failed");
    }

    function hit() external {
        hits++;
    }

    function burn(uint256 loops) external {
        for (uint256 i; i < loops; i++) {
            hits++;
        }
    }
}
