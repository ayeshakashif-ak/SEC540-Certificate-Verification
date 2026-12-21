// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @notice One university signs off-chain. Any account may pay transaction gas.
contract CertRegistry is EIP712 {
    bytes32 private constant CERTIFICATE_TYPEHASH =
        keccak256("Certificate(bytes32 certId,bytes32 docHash,uint64 issuedAt)");
    bytes32 private constant REVOCATION_TYPEHASH =
        keccak256("Revocation(bytes32 certId,uint64 revokedAt)");

    enum State { Absent, Active, Revoked }
    enum Result { NotFound, Valid, Mismatch, Revoked }
    struct Record {
        bytes32 docHash;
        uint64 issuedAt;
        State status;
    }

    address public immutable issuer;
    mapping(bytes32 => Record) public records;
    // Zero means unused. Revocation never frees a document for reissuance.
    mapping(bytes32 => bytes32) public certificateIdByHash;

    error InvalidIssuer();
    error InvalidId();
    error InvalidTime();
    error WrongSigner();
    error DuplicateId();
    error DuplicateDocument(bytes32 existingId);
    error UnknownId();
    error AlreadyRevoked();

    event RegistryCreated(address indexed university);
    event Issued(bytes32 indexed certId, bytes32 docHash, uint64 issuedAt);
    event Revoked(bytes32 indexed certId, uint64 revokedAt);

    constructor(address university) EIP712("CertRegistry", "3") {
        if (university == address(0)) revert InvalidIssuer();
        issuer = university;
        emit RegistryCreated(university);
    }

    function recordKey(bytes32 certId) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(certId));
    }

    function _authenticate(bytes32 structHash, bytes calldata sig) private view {
        address recovered = ECDSA.recover(_hashTypedDataV4(structHash), sig);
        if (recovered != issuer) revert WrongSigner();
    }

    function issue(bytes32 certId, bytes32 docHash, uint64 issuedAt, bytes calldata sig) external {
        if (certId == bytes32(0)) revert InvalidId();
        if (issuedAt == 0 || issuedAt > block.timestamp) revert InvalidTime();
        _authenticate(keccak256(abi.encode(CERTIFICATE_TYPEHASH, certId, docHash, issuedAt)), sig);
        bytes32 key = recordKey(certId);
        if (records[key].status != State.Absent) revert DuplicateId();
        bytes32 existingId = certificateIdByHash[docHash];
        if (existingId != bytes32(0)) revert DuplicateDocument(existingId);
        certificateIdByHash[docHash] = certId;
        records[key] = Record(docHash, issuedAt, State.Active);
        emit Issued(certId, docHash, issuedAt);
    }

    function revoke(bytes32 certId, uint64 revokedAt, bytes calldata sig) external {
        _authenticate(keccak256(abi.encode(REVOCATION_TYPEHASH, certId, revokedAt)), sig);
        Record storage record = records[recordKey(certId)];
        if (record.status == State.Absent) revert UnknownId();
        if (record.status == State.Revoked) revert AlreadyRevoked();
        if (revokedAt < record.issuedAt || revokedAt > block.timestamp) revert InvalidTime();
        record.status = State.Revoked;
        emit Revoked(certId, revokedAt);
    }

    function verify(bytes32 certId, bytes32 docHash) external view returns (Result) {
        Record storage record = records[recordKey(certId)];
        if (record.status == State.Absent) return Result.NotFound;
        if (record.docHash != docHash) return Result.Mismatch;
        if (record.status == State.Revoked) return Result.Revoked;
        return Result.Valid;
    }
}
