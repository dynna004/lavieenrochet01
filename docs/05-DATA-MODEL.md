# Amigurumi 3D Studio — Data Model and Pattern Specification

## 1. Purpose

This document defines the conceptual data model used by project management, both editors, validation, persistence, and 3D generation.

The exact TypeScript interfaces may evolve during implementation, but the principles in this document should remain stable.

## 2. Data model principles

1. One canonical pattern representation.
2. Editors are views over the canonical representation.
3. Each part owns a pattern when using part-based construction.
4. Continuous construction uses one primary pattern sequence.
5. Derived values such as stitch counts should be recalculable.
6. Persisted data must include a schema version.

## 3. Main entities

### Project
- `id`: unique identifier.
- `name`: project name.
- `description`: optional description.
- `constructionMode`: `part-based` or `continuous`.
- `parts`: collection of amigurumi parts.
- `continuousPattern`: optional pattern for continuous mode.
- `appearance`: project-level appearance settings.
- `createdAt` and `updatedAt`.
- `schemaVersion`.

### Part
- `id`: unique identifier.
- `name`: e.g. Head, Body, Arm.
- `pattern`: canonical pattern document.
- `transform`: position, rotation, and scale for assembly.
- `appearance`: color and material settings.
- `order`: display order.
- `visible`: visibility flag.

### PatternDocument
- `id`.
- `units`: round/row conventions if needed.
- `instructions`: ordered instruction nodes.
- `metadata`: optional notes and source information.

### Instruction nodes
The model should represent instructions as typed nodes rather than storing only raw strings.

Potential node types:
- `Round`
- `Row`
- `MagicRing`
- `Stitch`
- `Increase`
- `Decrease`
- `Chain`
- `RepeatGroup`
- `Join`
- `Note`

Every node extends a `BaseNode` carrying a stable `id` field so editor operations, selection, and diagnostics can reference nodes reliably. `Round` and `Row` nodes also support an optional `declaredCount` field to store the stitch count written in the pattern text.

## 4. Conceptual TypeScript shape

The following is illustrative, not a final implementation contract:

```ts
type ConstructionMode = "part-based" | "continuous";

type StitchKind = "SC" | "HDC" | "DC" | "SL_ST";

interface Project {
  id: string;
  name: string;
  description?: string;
  constructionMode: ConstructionMode;
  parts: AmigurumiPart[];
  continuousPattern?: PatternDocument;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

interface AmigurumiPart {
  id: string;
  name: string;
  pattern: PatternDocument;
  transform: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  };
  appearance: {
    color: string;
  };
  order: number;
  visible: boolean;
}

interface PatternDocument {
  id: string;
  instructions: PatternNode[];
}

interface BaseNode {
  id: string;
}

type PatternNode =
  | (BaseNode & {
      type: "round";
      number: number;
      children: PatternNode[];
      declaredCount?: number;
    })
  | (BaseNode & {
      type: "row";
      number: number;
      children: PatternNode[];
      declaredCount?: number;
    })
  | (BaseNode & { type: "magicRing" })
  | (BaseNode & { type: "stitch"; kind: StitchKind; count: number })
  | (BaseNode & { type: "increase"; stitch: StitchKind; count: number })
  | (BaseNode & { type: "decrease"; stitch: StitchKind; count: number })
  | (BaseNode & { type: "chain"; count: number })
  | (BaseNode & { type: "repeat"; times: number; children: PatternNode[] })
  | (BaseNode & { type: "join"; method: string })
  | (BaseNode & { type: "note"; text: string });
```

The final schema must be reviewed before implementation. For example, increase and decrease semantics, stitch types, magic ring nesting/ordering, and repeat groups need precise definitions.

## 5. Pattern notation for MVP

### 5.1 Supported tokens
Initial supported tokens:
- `MR`
- `CH`
- `SC`
- `HDC`
- `DC`
- `SL ST`
- `INC`
- `DEC`
- `xN` for repetition groups
- `Round N` and `Row N`

### 5.2 Standard canonical output format
The serializer produces a normalized, deterministic text representation using these standard conventions:
- `Round 1:` for round markers.
- `Row 1:` for row markers.
- `6 SC` for stitch count followed by stitch kind (uppercase, space-separated).
- `(SC, INC) x6` for repeated instruction groups.
- `(12)` for the declared ending stitch count.

Example:

```text
Round 1: MR 6 SC (6)
Round 2: INC x6 (12)
Round 3: (SC, INC) x6 (18)
Round 4: (2 SC, INC) x6 (24)
Round 5: 24 SC (24)
```

### 5.3 Input variations and normalization
The parser is planned to accept selected common input variations — such as `R1:` instead of `Round 1:` or `6sc` instead of `6 SC` — and normalize them into the standard canonical format above when serialized. Ambiguous or unsupported notation must be reported with diagnostics rather than guessed silently.

### 5.4 Row vs. Round semantics
- `Round` represents circular (in-the-round) crochet construction.
- `Row` represents back-and-forth (flat) crochet construction.
- Both are modeled as separate node types (`round` and `row`) because their structural and working mechanics differ.
- Additional metadata such as turning chain details and working direction can be added to these nodes when needed.

## 6. Stitch-count semantics

A basic stitch-count engine may use the following conceptual rules:
- A normal stitch (`SC`, `HDC`, `DC`) consumes one prior stitch and produces one stitch.
- An increase (`INC`) consumes one prior stitch and produces two stitches.
- A decrease (`DEC`) consumes two prior stitches and produces one stitch.
- `CH` is structural by default and is not automatically counted toward the active round's stitch total.
- `SL ST` is used by default for joining or closing and does not automatically increase the stitch total.
- If `CH` or `SL ST` is used in specialized contexts not yet supported by these baseline rules, the validator must emit a warning rather than silently assuming a count.
- Joining and turning instructions may affect structure without automatically changing stitch count.

These are simplified counting rules. The implementation must document supported contexts and avoid claiming universal crochet correctness.

For a round, the engine should track at least:
- Input stitch count, when known.
- Consumed stitches.
- Produced stitches.
- Declared final count, if supplied.
- Calculated final count.
- Diagnostics.

## 7. Parser and serializer

The parser converts supported text notation into the canonical model.

The serializer converts the canonical model into a normalized text representation.

Required properties:
- Deterministic output.
- Clear diagnostics for unsupported or malformed syntax.
- Round-trip equivalence for supported patterns.
- Preservation of meaningful notes where supported.
- No silent loss of user-authored content.

Exact formatting may normalize whitespace, but semantic meaning must remain equivalent.

## 8. Synchronization rules

- Puzzle editor commands update the canonical model.
- Text editor parses drafts into the canonical model only when valid.
- The text editor keeps invalid draft text visible.
- The preview uses the latest valid canonical model.
- A synchronization controller prevents update loops.
- The system should distinguish draft text from committed valid pattern data.

## 9. Geometry mapping data

The geometry layer may consume a normalized representation containing:
- Round/row order.
- Stitch counts.
- Increase/decrease distribution.
- Approximate round dimensions.
- Part identity.
- Optional user-specified shape hints.

### Continuous pattern mapping to 3D
For continuous construction:
- The pattern is stored as a single `PatternDocument`.
- The sequence of rounds/rows and changes in stitch counts are used to derive a geometry profile.
- That profile can be converted into a sequence of geometric cross-sections or rings.
- Users may later supply additional parameters such as radius, width, height, and smoothing to refine the approximation.
- Continuous patterns are not automatically split into anatomical parts (such as head, body, or arms).

Geometry mapping is an approximation. A stitch sequence alone may not uniquely determine the physical shape. The system may need explicit assumptions or shape parameters.

## 10. Persistence and migrations

Persist:
- Project metadata.
- Pattern model.
- Parts and transforms.
- Appearance settings.
- Schema version.

Do not persist transient UI state unless it materially improves the user experience.

When the schema changes:
1. Detect stored schema version.
2. Apply a migration when supported.
3. Preserve a backup or fail safely if migration cannot proceed.
4. Inform the user if recovery is required.

## 11. Open questions to refine with real patterns

Initial baseline decisions have been established for `PatternNode` structure, canonical notation, `Row` vs. `Round` separation, default `CH`/`SL ST` counting, and continuous-to-3D mapping. The following areas remain open and should be validated against real crochet patterns during implementation:

- Which additional notation variants should be supported by the parser.
- Turning chain conventions across different stitch heights and flat rows.
- Behavioral and geometric differences between joined rounds and spiral rounds.
- Shape hints and user-adjustable parameters for geometry generation.
- Handling patterns with uneven increase or decrease distributions.
