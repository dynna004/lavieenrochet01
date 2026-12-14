//! Kontrak tipe data Rust untuk Canonical Pattern Model (Phase 7).
//!
//! Konsep Rust yang dipelajari di file ini:
//! - `enum` bertag (`#[serde(tag = "type")]`) sebagai padanan langsung Discriminated Union TypeScript.
//! - `#[serde(rename_all = "camelCase")]` agar nama field Rust (`snake_case`) otomatis
//!   diserialisasi menjadi JSON `camelCase` yang 100% cocok dengan kontrak TypeScript.
//! - `Option<T>` sebagai pengganti `T | undefined` / `T | null` yang aman dari null-pointer.

use serde::{Deserialize, Serialize};

pub const CONTRACT_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum StitchKind {
    SC,
    HDC,
    DC,
    #[serde(rename = "SL_ST")]
    SlSt,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum PatternNode {
    #[serde(rename = "round")]
    Round {
        id: String,
        number: i32,
        children: Vec<PatternNode>,
        #[serde(rename = "declaredCount", skip_serializing_if = "Option::is_none")]
        declared_count: Option<i32>,
    },
    #[serde(rename = "row")]
    Row {
        id: String,
        number: i32,
        children: Vec<PatternNode>,
        #[serde(rename = "declaredCount", skip_serializing_if = "Option::is_none")]
        declared_count: Option<i32>,
    },
    #[serde(rename = "magicRing")]
    MagicRing { id: String },
    #[serde(rename = "stitch")]
    Stitch {
        id: String,
        kind: StitchKind,
        count: i32,
    },
    #[serde(rename = "increase")]
    Increase {
        id: String,
        stitch: StitchKind,
        count: i32,
    },
    #[serde(rename = "decrease")]
    Decrease {
        id: String,
        stitch: StitchKind,
        count: i32,
    },
    #[serde(rename = "chain")]
    Chain { id: String, count: i32 },
    #[serde(rename = "repeat")]
    Repeat {
        id: String,
        times: i32,
        children: Vec<PatternNode>,
    },
    #[serde(rename = "join")]
    Join { id: String, method: String },
    #[serde(rename = "note")]
    Note { id: String, text: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatternDocumentMetadata {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatternDocument {
    pub id: String,
    pub instructions: Vec<PatternNode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metadata: Option<PatternDocumentMetadata>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatternDiagnostic {
    pub code: String,
    pub severity: DiagnosticSeverity,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub column: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_column: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ParseResult {
    Ok {
        ok: bool,
        document: PatternDocument,
        diagnostics: Vec<PatternDiagnostic>,
    },
    Err {
        ok: bool,
        diagnostics: Vec<PatternDiagnostic>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundValidationMetrics {
    pub node_id: String,
    pub container_type: String,
    pub number: i32,
    pub line: usize,
    pub input_count: Option<i32>,
    pub consumed_stitches: i32,
    pub produced_stitches: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub declared_count: Option<i32>,
    pub calculated_count: i32,
    pub starts_with_magic_ring: bool,
    pub has_chain: bool,
    pub has_slip_stitch: bool,
    pub diagnostics: Vec<PatternDiagnostic>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatternValidationResult {
    pub valid: bool,
    pub rounds: Vec<RoundValidationMetrics>,
    pub final_stitch_count: i32,
    pub total_stitches_worked: i32,
    pub diagnostics: Vec<PatternDiagnostic>,
    pub error_count: usize,
    pub warning_count: usize,
}

