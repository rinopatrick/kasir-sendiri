# EM7PLUS canonical JSON r1 — independent byte specification

Status: design-authoritative lane specification; registry registration not claimed.

Authority scope: this document is the independent specification for `em7plus-canonical-json-r1` and `em7plus-amendment-payload-digest-v2`. Reviewers must be able to recompute vectors and artifact digests from this document alone. Validator source code is an executor, never the normative authority.

## Exact extraction grammar

The embedded contract payload in each SUP markdown artifact is exactly the bytes between one opening line ````json-contract` and the next closing line `````. Opening/closing fence lines are excluded. The payload itself ends at the final closing brace; no trailing LF is part of the JSON value. Git blob bytes are LF-normalized and authority is git blob content bytes, excluding git object headers.

## Canonical JSON lexical/domain rules

1. Charset: UTF-8 without BOM. Malformed UTF-8 is rejected before parsing.
2. Keys: ASCII Unicode scalar strings only. Duplicate keys reject-first-error. Object key order is ascending UTF-16 code-unit order; because keys are ASCII this coincides with byte/ASCII order. Astral key characters are forbidden, so surrogate-pair ordering never affects keys.
3. Array order: insertion order is significant and never sorted.
4. Whitespace: no insignificant whitespace. Composite tokens use exactly `,` and `:` separators with zero spaces. Leading/trailing whitespace or trailing bytes are invalid.
5. Numbers: integers only, inclusive range `-(2^53)+1` through `(2^53)-1`. No leading zero, no negative zero, no decimal point, no exponent, NaN, or Infinity. Measured/non-integral quantities are decimal strings, not JSON numbers.
6. Literals: exactly lowercase `true`, `false`, `null`; no other literal domain.
7. Strings: Unicode scalar values. Quotation mark is spelled `\"`; reverse solidus `\\`; backspace/tab/LF/formfeed/CR use `\b`,`\t`,`\n`,`\f`,`\r`; other U+0000..U+001F controls use lowercase `\u00xx`; solidus `/` is never escaped; every other scalar, including non-ASCII and astral characters, is literal UTF-8, never `\uXXXX`. Unpaired surrogates and malformed Unicode are invalid. Astral scalar values are single Unicode scalar values in input and encoded as their UTF-8 byte sequence in output.
8. Nullability/cardinality/type are part of each artifact recursive machine schema, not implicit prose.

## Digest algorithm binding

Identifier `em7plus-amendment-payload-digest-v2` is bound exactly to this preimage:

`SHA256(UTF8("em7plus/amendment-payload/v2") || BYTE 0x00 || canonicalJsonBytes(root object with only root key machinePayloadDigestSha256 removed))`

Domain separator byte sequence hex: `656d37706c75732f616d656e646d656e742d7061796c6f61642f763200`. Exclusion is root-only: nested keys named `machinePayloadDigestSha256` remain in the preimage. Output is lowercase hexadecimal SHA-256, 64 ASCII characters. No trailing newline, padding, length prefix, or additional domain bytes exist.

## Baseline blob digest rule

`baselineRedesignGitBlobSha256` means lowercase hexadecimal SHA-256 over exact git blob content bytes of the referenced file at the named baseline commit, excluding the git object header and with no newline normalization or path metadata. Positive/negative vectors below use the same rule over explicit content bytes.

## Machine vectors

```json-canonicalization-vectors
{
  "blobDigestVectors": [
    {
      "contentBytes": "",
      "id": "BV-P1-empty",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    },
    {
      "contentBytes": "abc",
      "id": "BV-P2-abc",
      "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    },
    {
      "contentBytes": "a\u0000b",
      "id": "BV-P3-binary-nul",
      "sha256": "59b271ae1bbcb1d31d41929817f4b16fb439eb4f31520b5ad1d5ce98920a7138"
    }
  ],
  "negativeBlobDigestVectors": [
    {
      "contentBytes": "abc",
      "id": "BV-N1-digest-mismatch",
      "incorrectSha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "rejectReason": "blob-digest-mismatch"
    }
  ],
  "negativeVectors": [
    {
      "id": "CV-N1-duplicate-key",
      "inputBytes": "{\"a\":1,\"a\":2}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N2-float",
      "inputBytes": "{\"a\":1.0}",
      "rejectReason": "number-out-of-domain"
    },
    {
      "id": "CV-N3-negative-zero",
      "inputBytes": "{\"a\":-0}",
      "rejectReason": "number-out-of-domain"
    },
    {
      "id": "CV-N4-lone-surrogate",
      "inputBytes": "{\"a\":\"\\ud800\"}",
      "rejectReason": "malformed-unicode"
    },
    {
      "id": "CV-N5-nonascii-key",
      "inputBytes": "{\"é\":1}",
      "rejectReason": "key-out-of-domain"
    },
    {
      "id": "CV-N6-exponent",
      "inputBytes": "{\"a\":1e2}",
      "rejectReason": "number-out-of-domain"
    },
    {
      "id": "CV-N7-trailing-byte",
      "inputBytes": "{}x",
      "rejectReason": "trailing-bytes"
    },
    {
      "id": "CV-N8-leading-whitespace",
      "inputBytes": " {}",
      "rejectReason": "leading-whitespace"
    }
  ],
  "positiveVectors": [
    {
      "canonicalBytes": "{}",
      "id": "CV-P1",
      "object": {},
      "payloadDigestSha256": "a60be0a9ca2e3a0897a825e7891ce75257f8e2d6b2b593ea7018e37ba0aad9c4"
    },
    {
      "canonicalBytes": "[]",
      "id": "CV-P2",
      "object": [],
      "payloadDigestSha256": "a60be0a9ca2e3a0897a825e7891ce75257f8e2d6b2b593ea7018e37ba0aad9c4"
    },
    {
      "canonicalBytes": "{\"a\":true,\"b\":1}",
      "id": "CV-P3",
      "object": {
        "a": true,
        "b": 1
      },
      "payloadDigestSha256": "8fc7e395d81ed5759bb2c370c8cb29ae6a1a8b6c6d0ca0dcb288f44692908f47"
    },
    {
      "canonicalBytes": "{\"x\":\"abc\"}",
      "id": "CV-P4",
      "object": {
        "x": "abc"
      },
      "payloadDigestSha256": "61721616a3254997b0dbde9e4a60fb2f8249d86b6516ff25464448d81a8542b2"
    },
    {
      "canonicalBytes": "{\"s\":\"quote\\\" slash/ backslash\\\\ controls\\b\\f\\n\\r\\t\\u0001é😀\"}",
      "id": "CV-P5",
      "object": {
        "s": "quote\" slash/ backslash\\ controls\b\f\n\r\t\u0001é😀"
      },
      "payloadDigestSha256": "9f1fc882c80b21f85f649b9f1471b2a3d01c3734e341fe6c0380624e2a806184"
    },
    {
      "canonicalBytes": "{\"machinePayloadDigestSha256\":\"root\",\"nested\":{\"machinePayloadDigestSha256\":\"kept\"},\"x\":1}",
      "id": "CV-P6",
      "object": {
        "machinePayloadDigestSha256": "root",
        "nested": {
          "machinePayloadDigestSha256": "kept"
        },
        "x": 1
      },
      "payloadDigestSha256": "623521a7f49f792308a68c5180eaee042bce3a998e4a613c41bbb7fc64cd1851"
    }
  ],
  "schema": "em7plus-canonicalization-vectors.v1",
  "vectorVersion": "r1"
}
```

Negative vector `inputBytes` values are logical byte spellings for parser/domain tests, not canonical output. Any implementation accepting one must fail closed. Artifact validators must also reject overclaim closure tokens when evidence does not pass; that integrity rule is outside canonicalization itself.
