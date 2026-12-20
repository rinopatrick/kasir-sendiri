# EM7PLUS canonical JSON r1 — independent byte specification

Status: design-authoritative lane specification; registry registration not claimed.

Authority scope: this document is the independent normative specification for `em7plus-canonical-json-r1` and `em7plus-amendment-payload-digest-v2`. A reviewer must be able to parse, canonicalize, verify vectors, and recompute artifact digests from this document alone. Validator source code is only one executor.

## Exact extraction grammar

The embedded contract payload in each SUP markdown artifact is exactly the bytes between one opening line ````json-contract` and the next closing line `````. Opening/closing fence lines are excluded. No byte is added or removed by extraction. Git blob content bytes, excluding git object headers, are authority.

The extracted bytes are **input JSON bytes**, not required to already be canonical output bytes. They may use insignificant JSON whitespace as defined below. Digest preimages always use canonical output bytes produced by the transformation in this specification, never raw extracted whitespace spelling.

## Total lexical input procedure

For every finite byte sequence, exactly one disposition is produced by applying these ordered rules; the first matching rule is the outcome:

1. `utf8-bom` reject if the first bytes are EF BB BF.
2. `malformed-utf8` reject if the bytes are not well-formed UTF-8.
3. `nesting-depth-out-of-domain` reject if maximum nesting depth exceeds 256. Depth is measured on the decoded text before full JSON parse by scanning left to right: inside a quoted string a reverse solidus escapes the following character and no bracket/brace counts; outside strings every `{` or `[` increments current depth and every `}` or `]` decrements current depth. The high-water count is maximum nesting depth. A root scalar has depth 0; an empty root object or array has depth 1. This preflight rule applies before full lexical validation, so excess depth is the exact outcome even when a later token is malformed.
4. `json-lexical-invalid` reject if the decoded text is empty, whitespace-only, or does not parse as exactly one JSON value under RFC 8259 structural/string grammar as restricted here.
5. `trailing-bytes` reject if a complete JSON value ends before the final input byte and the trailing byte sequence is not insignificant whitespace; a non-whitespace trailing byte is invalid.
6. `duplicate-key` reject if any object contains the same key string twice; rejection is fail-first and no later key wins.
7. `key-out-of-domain` reject if any object key contains a non-ASCII scalar or malformed Unicode.
8. `malformed-unicode` reject if any string contains an unpaired surrogate or non-scalar value.
9. `number-out-of-domain` reject for any non-integer number, exponent, decimal point, negative zero, integer outside inclusive range `-(2^53)+1..(2^53)-1`, NaN, or Infinity.
10. `digest-root-not-object` reject only for payload-digest verification if the accepted root JSON value is not an object. This does not make arrays invalid JSON input generally; it makes them outside payload-digest domain.
11. Otherwise the input is accepted exactly once as a JSON value and canonicalized below. Boolean literals are exactly lowercase `true` and `false`; null literal is exactly `null`.

Depth oracle note: vector `CV-P9-max-nesting-depth-256` is the deepest accepted boundary input; vectors `CV-N16-nesting-depth-257-exceeded` and `CV-N17-reviewer-498-array-nesting` must reject exact `nesting-depth-out-of-domain`. The reviewer probe nests 498 arrays inside a root object; because this specification counts the root object as depth 1, its total high-water depth is 499. Deep positive vector entries may omit `object` because embedding the object would make this vector document itself exceed the bounded depth; parse acceptance, canonical bytes, and payload digest remain exact oracle.

Overlap oracle note: vectors `CV-N10` through `CV-N15` are exact duplicate-key/number-domain overlap probes. They all must reject as `duplicate-key` because rule 6 precedes rule 9. Positive controls `CV-P7`/`CV-P8` prove that repeated values and maximum-safe integers under distinct keys remain accepted.

Insignificant whitespace is only U+0020, U+0009, U+000A, or U+000D occurring outside strings and between JSON lexical tokens. It is ignored for canonical output. It has no semantic significance and never changes array order or object membership.

## Canonical output byte rules

1. Charset UTF-8 without BOM.
2. Object keys ASCII only, sorted ascending by UTF-16 code-unit order. Because keys are ASCII, this coincides with byte order; astral keys are forbidden so surrogate-pair ordering cannot occur in keys.
3. Array order is significant and never sorted.
4. Composite separators are exactly `,` and `:` with no spaces. No leading/trailing whitespace or trailing bytes exist in canonical output.
5. Integers emit decimal without leading zero; negative zero is outside domain. Non-integral measured quantities must be decimal strings, not JSON numbers.
6. Strings emit Unicode scalar values literally as UTF-8 except: quotation mark `\"`; reverse solidus `\\`; backspace/tab/LF/formfeed/CR as `\b`,`\t`,`\n`,`\f`,`\r`; other U+0000..U+001F controls as lowercase `\u00xx`; solidus `/` is never escaped; non-ASCII and astral scalar values are never `\uXXXX` escaped.
7. Canonical output is unique for each accepted input value.

## Digest algorithm binding

Identifier `em7plus-amendment-payload-digest-v2` is bound exactly to this preimage:

`SHA256(UTF8("em7plus/amendment-payload/v2") || BYTE 0x00 || canonicalJsonBytes(root object with only root key machinePayloadDigestSha256 removed))`

Domain separator byte sequence hex: `656d37706c75732f616d656e646d656e742d7061796c6f61642f763200`. Exclusion is root-only: nested keys named `machinePayloadDigestSha256` remain in the preimage. Output is lowercase hexadecimal SHA-256, 64 ASCII characters. No trailing newline, padding, length prefix, or additional domain bytes exist. Payload digest verification domain is root objects only.

## Baseline blob digest rule

`baselineRedesignGitBlobSha256` means lowercase hexadecimal SHA-256 over exact git blob content bytes of the referenced file at the named baseline commit, excluding the git object header and with no newline normalization or path metadata. Positive and negative vectors below use the same rule over explicit content bytes.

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
      "id": "CV-N8-empty-input",
      "inputBytes": "",
      "rejectReason": "json-lexical-invalid"
    },
    {
      "id": "CV-N9-array-root-digest",
      "inputBytes": "[]",
      "rejectReason": "digest-root-not-object"
    },
    {
      "id": "CV-N10-overlap-duplicate-float-second",
      "inputBytes": "{\"a\":1,\"a\":1.0}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N11-overlap-duplicate-exponent-second",
      "inputBytes": "{\"a\":1,\"a\":1e2}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N12-overlap-duplicate-negative-zero-second",
      "inputBytes": "{\"a\":1,\"a\":-0}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N13-overlap-duplicate-float-first",
      "inputBytes": "{\"a\":1.0,\"a\":1}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N14-overlap-duplicate-valid-integer-control",
      "inputBytes": "{\"a\":1,\"a\":2}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N15-overlap-duplicate-large-integer-second",
      "inputBytes": "{\"a\":1,\"a\":9007199254740993}",
      "rejectReason": "duplicate-key"
    },
    {
      "id": "CV-N16-nesting-depth-257-exceeded",
      "inputBytes": "{\"a\":[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]}",
      "rejectReason": "nesting-depth-out-of-domain"
    },
    {
      "id": "CV-N17-reviewer-498-array-nesting",
      "inputBytes": "{\"a\":[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]}",
      "rejectReason": "nesting-depth-out-of-domain"
    }
  ],
  "positiveVectors": [
    {
      "canonicalBytes": "{}",
      "id": "CV-P1-empty-object",
      "inputBytes": "{}",
      "object": {},
      "payloadDigestSha256": "a60be0a9ca2e3a0897a825e7891ce75257f8e2d6b2b593ea7018e37ba0aad9c4"
    },
    {
      "canonicalBytes": "{\"a\":true,\"b\":1}",
      "id": "CV-P2-simple-object",
      "inputBytes": "{\"a\":true,\"b\":1}",
      "object": {
        "a": true,
        "b": 1
      },
      "payloadDigestSha256": "8fc7e395d81ed5759bb2c370c8cb29ae6a1a8b6c6d0ca0dcb288f44692908f47"
    },
    {
      "canonicalBytes": "{\"x\":\"abc\"}",
      "id": "CV-P3-string-object",
      "inputBytes": "{\"x\":\"abc\"}",
      "object": {
        "x": "abc"
      },
      "payloadDigestSha256": "61721616a3254997b0dbde9e4a60fb2f8249d86b6516ff25464448d81a8542b2"
    },
    {
      "canonicalBytes": "{\"s\":\"quote\\\" slash/ backslash\\\\ controls\\b\\f\\n\\r\\t\\u0001é😀\"}",
      "id": "CV-P4-exact-escaping",
      "inputBytes": "{\"s\":\"quote\\\" slash/ backslash\\\\ controls\\b\\f\\n\\r\\t\\u0001é😀\"}",
      "object": {
        "s": "quote\" slash/ backslash\\ controls\b\f\n\r\t\u0001é😀"
      },
      "payloadDigestSha256": "9f1fc882c80b21f85f649b9f1471b2a3d01c3734e341fe6c0380624e2a806184"
    },
    {
      "canonicalBytes": "{\"machinePayloadDigestSha256\":\"root\",\"nested\":{\"machinePayloadDigestSha256\":\"kept\"},\"x\":1}",
      "id": "CV-P5-root-only-exclusion",
      "inputBytes": "{\"machinePayloadDigestSha256\":\"root\",\"nested\":{\"machinePayloadDigestSha256\":\"kept\"},\"x\":1}",
      "object": {
        "machinePayloadDigestSha256": "root",
        "nested": {
          "machinePayloadDigestSha256": "kept"
        },
        "x": 1
      },
      "payloadDigestSha256": "623521a7f49f792308a68c5180eaee042bce3a998e4a613c41bbb7fc64cd1851"
    },
    {
      "canonicalBytes": "{\"a\":1,\"b\":[true,null]}",
      "id": "CV-P6-insignificant-whitespace-input",
      "inputBytes": "{\n  \"a\" : 1,\n\t\"b\" : [ true, null ]\n}",
      "object": {
        "a": 1,
        "b": [
          true,
          null
        ]
      },
      "payloadDigestSha256": "19e364479387cdb34151c845dadf304222a1f5d0111f7ef28d267a038123fb4c"
    },
    {
      "canonicalBytes": "{\"a\":1,\"b\":1}",
      "id": "CV-P7-distinct-keys-same-integer",
      "inputBytes": "{\"a\":1,\"b\":1}",
      "object": {
        "a": 1,
        "b": 1
      },
      "payloadDigestSha256": "a64c1743e3061d0b4eb55ec253de076626c9d7fd9656d3866df591474f150b75"
    },
    {
      "canonicalBytes": "{\"a\":9007199254740991,\"b\":9007199254740991}",
      "id": "CV-P8-distinct-keys-max-safe-integer",
      "inputBytes": "{\"a\":9007199254740991,\"b\":9007199254740991}",
      "object": {
        "a": 9007199254740991,
        "b": 9007199254740991
      },
      "payloadDigestSha256": "9caf4bdd342db942ecebba8db575dde6c9479c9bd60a3914175aad054193d567"
    },
    {
      "canonicalBytes": "{\"a\":[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]}",
      "id": "CV-P9-max-nesting-depth-256",
      "inputBytes": "{\"a\":[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]}",
      "payloadDigestSha256": "88843b3610f5261cc61aad4a2c18612512205a048dae7351ff465f31c9116e92"
    },
    {
      "canonicalBytes": "{\"a\":true,\"b\":1}",
      "id": "CV-P10-object-member-order-insignificant",
      "inputBytes": "{\"b\":1,\"a\":true}",
      "object": {
        "a": true,
        "b": 1
      },
      "payloadDigestSha256": "8fc7e395d81ed5759bb2c370c8cb29ae6a1a8b6c6d0ca0dcb288f44692908f47"
    }
  ],
  "schema": "em7plus-canonicalization-vectors.v2",
  "vectorVersion": "r2-total-lexical"
}
```

Positive vector validation requires all of: input accepted, canonical output byte-equal `canonicalBytes`, and payload digest equal `payloadDigestSha256`. Negative vector validation requires exact `rejectReason`, not merely boolean rejection. Blob digest mismatch is a negative oracle: an implementation must not accept `incorrectSha256` as the digest of `contentBytes`.
